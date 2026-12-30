import { expect, test as base } from '@playwright/test'

export { expect }

/**
 * `grimer` drives the app on a real folder: the Origin Private File System of
 * the test's own browser context, so every test starts clean and deletions are real.
 */
export const test = base.extend({
  grimer: async ({ page }, use) => {
    await page.addInitScript(() => {
      window.showDirectoryPicker = () => navigator.storage.getDirectory()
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
    this.photo = page.locator('.card-wrapper').getByRole('img')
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

  /** Fills the folder with one generated picture per name, then opens it in the app. */
  async open(names) {
    await this.page.goto('')
    await this.page.evaluate(async (names) => {
      const folder = await navigator.storage.getDirectory()
      const canvas = document.createElement('canvas')
      canvas.width = 400
      canvas.height = 600
      const ctx = canvas.getContext('2d')
      ctx.font = '60px sans-serif'
      for (const [i, name] of names.entries()) {
        ctx.fillStyle = `hsl(${i * 70}, 70%, 45%)`
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.fillStyle = 'white'
        ctx.fillText(name, 40, 300)
        const picture = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg'))
        const writable = await (await folder.getFileHandle(name, { create: true })).createWritable()
        await writable.write(picture)
        await writable.close()
      }
    }, names)
    await this.openFolderButton.tap()
    await expect(this.photo).toBeVisible()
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
    const name = await this.photoName()
    await action()
    await expect(this.page.locator('.card-wrapper').getByRole('img', { name, exact: true })).toHaveCount(0)
    return name
  }

  /**
   * One-finger horizontal swipe of `dx` pixels across the middle of the screen.
   * It has the pace of a real finger: after an instant swipe Chromium ignores the next tap for a while.
   */
  async swipe(dx) {
    const { width, height } = this.page.viewportSize()
    const x = (width - dx) / 2
    const y = height / 2
    const steps = 8
    const cdp = await this.page.context().newCDPSession(this.page)
    const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    await touch('touchStart', [{ x, y }])
    for (let i = 1; i <= steps; i++) {
      await this.page.waitForTimeout(20)
      await touch('touchMove', [{ x: x + (dx * i) / steps, y }])
    }
    await this.page.waitForTimeout(100)
    await touch('touchEnd', [])
    await cdp.detach()
  }

  /** Simulates the space taken by the system bar at the bottom of the screen. */
  async setBottomInset(bottom) {
    const cdp = await this.page.context().newCDPSession(this.page)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom } })
  }
}
