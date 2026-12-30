import { expect, test as base } from '@playwright/test'

export { expect }

/**
 * `grimer` drives the app on a real folder: the Origin Private File System of
 * the test's own browser context, so every test starts clean and deletions are real.
 */
export const test = base.extend({
  grimer: async ({ page }, use) => {
    await page.addInitScript(() => {
      window.showDirectoryPicker = (options) => {
        window.pickerOptions = options
        return navigator.storage.getDirectory()
      }
    })
    await use(new Grimer(page))
  }
})

class Grimer {
  /** Messages of the dialogs shown so far. */
  dialogs = []
  /** Set to false to answer "Cancel" to the next dialogs. */
  acceptDialogs = true

  constructor(page) {
    this.page = page
    this.card = page.locator('.card-wrapper')
    this.media = this.card.locator('.media-card').filter({ visible: true }) // not the one that is preloading
    this.photo = this.media.getByRole('img')
    this.video = this.media.locator('video')
    this.keepButton = page.getByRole('button', { name: 'Keep (Left)' })
    this.deleteButton = page.getByRole('button', { name: 'Delete (Right)' })
    this.reviewButton = page.getByRole('button', { name: /^Review \d+ marked$/ })
    this.allDone = page.getByRole('heading', { name: 'All Done!' })
    this.reviewAtEndButton = page.getByRole('button', { name: 'Review Deletions' })
    this.reviewTitle = page.getByRole('heading', { name: 'Review Deletions' })
    this.reviewItems = page.locator('.grid-item')
    this.backButton = page.getByRole('button', { name: 'Back to Swipe' })
    this.deleteForeverButton = page.getByRole('button', { name: 'DELETE FOREVER' })
    this.openFolderButton = page.getByRole('button', { name: 'Open Folder' })

    page.on('dialog', async (dialog) => {
      this.dialogs.push(dialog.message())
      await (this.acceptDialogs ? dialog.accept() : dialog.dismiss())
    })
  }

  /** Fills the folder with one generated picture (or one-second video, for .webm) per name, then opens it in the app. */
  async open(names) {
    await this.page.goto('')
    await this.page.evaluate(async (names) => {
      const folder = await navigator.storage.getDirectory()
      const canvas = document.createElement('canvas')
      canvas.width = 400
      canvas.height = 600
      const ctx = canvas.getContext('2d')
      ctx.font = '60px sans-serif'
      const recordCanvas = async () => {
        const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' })
        const recorded = new Promise((resolve) => { recorder.ondataavailable = (e) => resolve(e.data) })
        recorder.start()
        const start = performance.now()
        while (performance.now() - start < 1000) {
          ctx.fillRect(0, 0, 1, 1) // a still canvas records no frames
          await new Promise(requestAnimationFrame)
        }
        recorder.stop()
        return recorded
      }
      for (const [i, name] of names.entries()) {
        ctx.fillStyle = `hsl(${i * 70}, 70%, 45%)`
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.fillStyle = 'white'
        ctx.fillText(name, 40, 300)
        const content = name.endsWith('.webm')
          ? await recordCanvas()
          : await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg'))
        const writable = await (await folder.getFileHandle(name, { create: true })).createWritable()
        await writable.write(content)
        await writable.close()
      }
    }, names)
    await this.openFolderButton.tap()
    await expect(this.deleteButton).toBeEnabled() // the photo is visible, or the video has its real size
  }

  /** Names of the files that are really in the folder, sorted. */
  filesOnDisk() {
    return this.page.evaluate(async () => {
      const names = []
      for await (const name of (await navigator.storage.getDirectory()).keys()) {
        if (!name.endsWith('.crswap')) names.push(name) // temporary file of lockFile()
      }
      return names.sort()
    })
  }

  /** Names of the photos in the order the app shows them, which is up to the browser. */
  folderOrder() {
    return this.page.evaluate(async () => {
      const names = []
      for await (const name of (await navigator.storage.getDirectory()).keys()) names.push(name)
      return names
    })
  }

  /** Makes an operation on a file ("getFile", "remove"...) wait for the returned function to be called. */
  async hold(method, name) {
    const release = await this.page.evaluateHandle(({ method, name }) => {
      let release
      const released = new Promise((resolve) => { release = resolve })
      const original = FileSystemFileHandle.prototype[method]
      FileSystemFileHandle.prototype[method] = async function (...args) {
        if (this.name === name) await released
        return original.apply(this, args)
      }
      return release
    }, { method, name })
    return () => release.evaluate((release) => release())
  }

  /** Keeps a file in use, so the browser refuses to delete it. Returns the function that frees it. */
  async lockFile(name) {
    const writable = await this.page.evaluateHandle(async (name) => {
      const folder = await navigator.storage.getDirectory()
      return (await folder.getFileHandle(name)).createWritable()
    }, name)
    return () => writable.evaluate((w) => w.abort())
  }

  /** Name of the photo on screen. The folder order is up to the browser: read it, do not assume it. */
  photoName() {
    return this.photo.getAttribute('alt')
  }

  /**
   * Checks that the picture on screen is the one in the file with that name.
   * With `painted` it looks at a screenshot, which is slower but is what the user sees.
   */
  async checkPhoto({ painted = false } = {}) {
    await expect(async () => {
      const screenshot = painted ? (await this.photo.screenshot()).toString('base64') : null
      const difference = await this.photo.evaluate(async (img, screenshot) => {
        const thumbnail = async (picture) => {
          const bitmap = await createImageBitmap(picture, { resizeWidth: 8, resizeHeight: 12, resizeQuality: 'high' })
          const ctx = new OffscreenCanvas(8, 12).getContext('2d')
          ctx.drawImage(bitmap, 0, 0)
          return ctx.getImageData(0, 0, 8, 12).data
        }
        const folder = await navigator.storage.getDirectory()
        const real = await thumbnail(await (await folder.getFileHandle(img.alt)).getFile())
        const shown = await thumbnail(screenshot ? await (await fetch(`data:image/png;base64,${screenshot}`)).blob() : img)
        return Math.max(...shown.map((value, i) => Math.abs(value - real[i])))
      }, screenshot)
      expect(difference).toBeLessThan(18) // at most 10 for the same picture, at least 26 for two of open()
    }).toPass({ timeout: 5000 })
  }

  /** Names of the photos in the review, in the order they are shown. */
  async reviewNames() {
    await expect(this.reviewTitle).toBeVisible()
    await expect(this.reviewItems.getByRole('img')).toHaveCount(await this.reviewItems.count())
    return this.reviewItems.getByRole('img').evaluateAll((images) => images.map((img) => img.alt))
  }

  restoreButton(name) {
    return this.reviewItems
      .filter({ has: this.page.getByRole('img', { name, exact: true }) })
      .getByRole('button', { name: 'Restore' })
  }

  // Each of these acts on the photo on screen, waits until it is gone and returns its name.
  tapDelete() { return this.#choose(() => this.deleteButton.tap()) }
  tapKeep() { return this.#choose(() => this.keepButton.tap()) }
  swipeRight() { return this.#choose(() => this.swipe(200)) }
  swipeLeft() { return this.#choose(() => this.swipe(-200)) }

  async #choose(action) {
    await expect(this.deleteButton).toBeEnabled() // the photo is visible
    await this.checkPhoto()
    const name = await this.photoName()
    await action()
    await expect(this.card.getByRole('img', { name, exact: true })).toHaveCount(0)
    return name
  }

  /**
   * One-finger horizontal swipe of `dx` pixels across the middle of the screen.
   * The finger stops for a moment before it is lifted.
   */
  async swipe(dx) {
    const { width, height } = this.page.viewportSize()
    const x = (width - dx) / 2
    await this.drag([x, height / 2], [x + dx, height / 2], { pause: 100 })
  }

  /** One-finger drag from a point to another. The finger is lifted while it is still moving, unless there is a `pause`. */
  async drag(from, to, { pause = 0 } = {}) {
    await this.touch('touchStart', from)
    await this.moveTouch([from], [to])
    await this.page.waitForTimeout(pause)
    await this.touch('touchEnd')
  }

  /** Moves the fingers that are down, in a straight line and at the pace of a real hand (about 170 ms). */
  async moveTouch(from, to) {
    const steps = 8
    for (let i = 1; i <= steps; i++) {
      await this.page.waitForTimeout(20)
      await this.touch('touchMove', ...from.map(([x, y, id], finger) => [
        x + ((to[finger][0] - x) * i) / steps,
        y + ((to[finger][1] - y) * i) / steps,
        id
      ]))
    }
  }

  /**
   * Raw touch event. Each point is [x, y, finger], where `finger` is a number, needed only with more than one.
   * List all the fingers that are down; for touchEnd only the ones to lift, or none to lift them all.
   */
  async touch(type, ...points) {
    this.cdp ??= await this.page.context().newCDPSession(this.page)
    await this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id = 0]) => ({ x, y, id })) })
  }

  /** Simulates the space taken by the system bar at the bottom of the screen. */
  async setBottomInset(bottom) {
    const cdp = await this.page.context().newCDPSession(this.page)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom } })
  }
}
