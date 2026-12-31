import { expect, test as base } from '@playwright/test'

// As written in the user's folder: the name must not change, or the old trash is no longer found
export const TRASH_FOLDER = '_Grimer trash'

export { expect }

/** The part of contentOnDisk() about these names. */
export const pick = (content, names) => Object.fromEntries(names.map((name) => [name, content[name]]))

/** The part of contentOnDisk() that is not about these names. */
export const without = (content, names) => pick(content, Object.keys(content).filter((name) => !names.includes(name)))

/**
 * `grimer` drives the app on a real folder: the Origin Private File System of
 * the test's own browser context, so every test starts clean and deletions are real.
 */
export const test = base.extend({
  grimer: async ({ page }, use) => use(await driveApp(page))
})

/** The same as the `grimer` fixture, on a page opened by the test. */
export async function driveApp(page) {
  await page.addInitScript(() => {
    window.showDirectoryPicker = (options) => {
      window.pickerOptions = options
      return navigator.storage.getDirectory()
    }
  })
  await page.context().addInitScript(() => { // in the tabs opened later too
    // For the methods below: the folder where the file with this path is, and its name
    window.locate = async (path, { root, create = false } = {}) => {
      const names = path.split('/')
      const name = names.pop()
      let parent = root ?? await navigator.storage.getDirectory()
      for (const folder of names) parent = await parent.getDirectoryHandle(folder, { create })
      return { parent, name }
    }
  })
  return new Grimer(page)
}

class Grimer {
  /** Messages of the dialogs shown so far. */
  dialogs = []
  /** Set to false to answer "Cancel" to the next dialogs. */
  acceptDialogs = true
  /** Called while a dialog is open, before the answer. */
  onDialog = async () => {}

  constructor(page) {
    this.page = page
    this.card = page.locator('.card-wrapper')
    this.media = this.card.locator('.media-card').filter({ visible: true }) // not the one that is preloading
    this.photo = this.media.getByRole('img')
    this.video = this.media.locator('video')
    this.keepButton = page.getByRole('button', { name: 'Keep (Left)' })
    this.deleteButton = page.getByRole('button', { name: 'Delete (Right)' })
    this.undoButton = page.getByRole('button', { name: 'Undo' })
    this.counter = page.locator('.counter')
    this.skipped = page.locator('.skipped')
    this.folderSign = this.card.locator('.folder-sign')
    this.reviewButton = page.getByRole('button', { name: /^Review \d+ marked$/ })
    this.allDone = page.getByRole('heading', { name: 'All Done!' })
    this.reviewAtEndButton = page.getByRole('button', { name: 'Review Deletions' })
    this.reviewTitle = page.getByRole('heading', { name: 'Review Deletions' })
    this.reviewItems = page.locator('.grid-item')
    this.backButton = page.getByRole('button', { name: 'Back to Swipe' })
    this.moveToTrashButton = page.getByRole('button', { name: 'Move to trash' })
    this.sortOrder = page.getByRole('combobox', { name: 'Photo order' })
    this.includeSubfolders = page.getByRole('checkbox', { name: 'Include subfolders' })
    this.resumeButton = page.getByRole('button', { name: /^Resume/ })
    this.introText = page.locator('.intro-screen p')
    this.openFolderButton = page.getByRole('button', { name: 'Open Folder' })
    this.trashButton = page.getByRole('button', { name: /^Trash \(\d+\)$/ })
    this.trashTitle = page.getByRole('heading', { name: 'Trash', exact: true })
    this.trashItems = page.locator('.grid-item')
    this.gridPaths = page.locator('.grid-item .folder-path') // of the subfolders
    this.leaveTrashButton = page.getByRole('button', { name: '← Back', exact: true })
    this.restoreAllButton = page.getByRole('button', { name: 'Restore all' })
    this.emptyTrashButton = page.getByRole('button', { name: 'Empty trash' })

    page.on('dialog', async (dialog) => {
      this.dialogs.push(dialog.message())
      await this.onDialog()
      await (this.acceptDialogs ? dialog.accept() : dialog.dismiss())
    })
  }

  /**
   * Fills the folder with one generated picture (or one-second video, for .webm, .mov and .3gp) per name, then opens it in
   * the app. Wherever a name is needed it can be a path too, such as "Trips/a.jpg".
   */
  async open(names, { withSubfolders = false, ...options } = {}) {
    await this.page.goto('')
    await this.addPhotos(names, options)
    await this.includeSubfolders.setChecked(withSubfolders)
    await this.openFolderButton.tap()
    await expect(this.deleteButton).toBeEnabled() // the photo is visible, or the video has its real size
  }

  /** Reloads the app and opens the folder as it is. */
  async reopen() {
    await this.page.goto('')
    await this.openFolderButton.tap()
  }

  /** Starts the app again and goes back to the session left halfway. */
  async resume() {
    await this.page.goto('')
    await this.resumeButton.tap()
  }

  /** Deletes a photo, or a subfolder with all that is inside, as another app would do. */
  async removePhoto(path) {
    await this.page.evaluate(async (path) => {
      const { parent, name } = await window.locate(path)
      await parent.removeEntry(name, { recursive: true })
    }, path)
  }

  /**
   * Adds one generated picture per name. The same name with another `hue` is a different picture.
   * Pictures are 400x600; with `scale` 20 they have 96 megapixels, and drawing one takes a while.
   * Each one is newer than those before it, so the app shows them from the last one.
   */
  async addPhotos(names, { hue = 0, scale = 1, inTrash = false, page = this.page } = {}) {
    await page.evaluate(async ({ names, hue, scale, inTrash, trashFolder }) => {
      let folder = await navigator.storage.getDirectory()
      if (inTrash) folder = await folder.getDirectoryHandle(trashFolder)
      const canvas = document.createElement('canvas')
      canvas.width = 400 * scale
      canvas.height = 600 * scale
      const ctx = canvas.getContext('2d')
      ctx.scale(scale, scale)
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
      for (const [i, path] of names.entries()) {
        const { parent, name } = await window.locate(path, { root: folder, create: true })
        ctx.fillStyle = `hsl(${hue + i * 70}, 70%, 45%)`
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.fillStyle = 'white'
        ctx.fillText(path, 40, 300)
        const content = /\.(webm|mov|3gp)$/i.test(name)
          ? await recordCanvas()
          : await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg'))
        const file = await parent.getFileHandle(name, { create: true })
        const writable = await file.createWritable()
        await writable.write(content)
        await writable.close()
        const { lastModified } = await file.getFile()
        while (Date.now() <= lastModified) await new Promise((resolve) => setTimeout(resolve)) // a millisecond at most
      }
    }, { names, hue, scale, inTrash, trashFolder: TRASH_FOLDER })
  }

  /** Adds a file with this content, a text or an array of bytes, or replaces the one with the same path. */
  async addFile(path, content) {
    await this.page.evaluate(async ({ path, base64 }) => {
      const { parent, name } = await window.locate(path, { create: true })
      const file = await parent.getFileHandle(name, { create: true })
      const writable = await file.createWritable()
      await writable.write(Uint8Array.fromBase64(base64))
      await writable.close()
      const { lastModified } = await file.getFile()
      while (Date.now() <= lastModified) await new Promise((resolve) => setTimeout(resolve)) // as in addPhotos()
    }, { path, base64: Buffer.from(content).toString('base64') })
  }

  /** Replaces a photo in the trash with another one that has the same name and size. */
  async replaceInTrash(name, { page = this.page } = {}) {
    await page.evaluate(async ({ name, trashFolder }) => {
      const trash = await (await navigator.storage.getDirectory()).getDirectoryHandle(trashFolder)
      const file = await trash.getFileHandle(name)
      const bytes = new Uint8Array(await (await file.getFile()).arrayBuffer())
      bytes[bytes.length - 1] ^= 1
      const writable = await file.createWritable()
      await writable.write(bytes)
      await writable.close()
    }, { name, trashFolder: TRASH_FOLDER })
  }

  /** Names of the files that are really in the folder, sorted. The trash is not included. */
  async filesOnDisk() {
    return Object.keys(await this.contentOnDisk())
  }

  /** Name → hash of the content of the files that are really in the folder, or in its trash. Sorted by name. */
  contentOnDisk({ inTrash = false } = {}) {
    return this.page.evaluate(async ({ inTrash, trashFolder }) => {
      let folder = await navigator.storage.getDirectory()
      if (inTrash) folder = await folder.getDirectoryHandle(trashFolder)
      const hashes = []
      for await (const [name, entry] of folder.entries()) {
        if (entry.kind !== 'file' || name.endsWith('.crswap')) continue // temporary file of lockFile()
        const hash = await crypto.subtle.digest('SHA-256', await (await entry.getFile()).arrayBuffer())
        hashes.push([name, new Uint8Array(hash).toHex()])
      }
      return Object.fromEntries(hashes.sort(([a], [b]) => (a < b ? -1 : 1)))
    }, { inTrash, trashFolder: TRASH_FOLDER })
  }

  /**
   * Path → hash of the content of everything in the folder, at every level and with its trash; path + "/" → null for each
   * subfolder. Sorted by path.
   */
  treeOnDisk() {
    return this.page.evaluate(async () => {
      const found = []
      const visit = async (folder, prefix) => {
        for await (const [name, entry] of folder.entries()) {
          if (name.endsWith('.crswap')) continue // temporary file of lockFile()
          if (entry.kind === 'directory') {
            found.push([`${prefix}${name}/`, null])
            await visit(entry, `${prefix}${name}/`)
          } else {
            const hash = await crypto.subtle.digest('SHA-256', await (await entry.getFile()).arrayBuffer())
            found.push([prefix + name, new Uint8Array(hash).toHex()])
          }
        }
      }
      await visit(await navigator.storage.getDirectory(), '')
      return Object.fromEntries(found.sort(([a], [b]) => (a < b ? -1 : 1)))
    })
  }

  /** Names of the photos on the disk in the order the app should show them: from the newest, or by name with the same date. */
  folderOrder() {
    return this.page.evaluate(async () => {
      const files = []
      for await (const entry of (await navigator.storage.getDirectory()).values()) {
        if (entry.kind === 'file') files.push(await entry.getFile())
      }
      return files.sort((a, b) => b.lastModified - a.lastModified || (a.name < b.name ? -1 : 1)).map((file) => file.name)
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

  /** Like contentOnDisk(), for the photos in the trash. */
  async trashOnDisk() {
    const content = await this.contentOnDisk({ inTrash: true })
    delete content['.nomedia']
    return content
  }

  /** Keeps a file in use, so the browser refuses to move or delete it. Returns the function that frees it. */
  async lockFile(path, { inTrash = false } = {}) {
    const writable = await this.page.evaluateHandle(async ({ path, inTrash, trashFolder }) => {
      let folder = await navigator.storage.getDirectory()
      if (inTrash) folder = await folder.getDirectoryHandle(trashFolder)
      const { parent, name } = await window.locate(path, { root: folder })
      return (await parent.getFileHandle(name)).createWritable()
    }, { path, inTrash, trashFolder: TRASH_FOLDER })
    return () => writable.evaluate((w) => w.abort())
  }

  /** Leaves only `bytes` of free space on the disk. Returns the function that puts it back. */
  async limitFreeSpace(bytes) {
    const cdp = await this.page.context().newCDPSession(this.page)
    const { origin, usage } = await this.page.evaluate(async () => ({ origin, ...await navigator.storage.estimate() }))
    await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: usage + bytes })
    return () => cdp.send('Storage.overrideQuotaForOrigin', { origin })
  }

  /** Name of the photo on screen. */
  photoName() {
    return this.photo.getAttribute('alt')
  }

  /** Its name with the subfolder that the app shows, if there is one. null when there is no photo on screen. */
  photoPath() {
    return this.page.evaluate(() => {
      const name = document.querySelector('.card-wrapper .media-card:not(.preloading) [alt]')?.alt
      const folder = document.querySelector('.card-wrapper .folder-sign')?.textContent
      return name ? [folder, name].filter(Boolean).join('/') : null
    })
  }

  /**
   * Checks that the picture on screen is the one in the file with that name.
   * With `painted` it looks at a screenshot, which is slower but is what the user sees.
   */
  async checkPhoto({ painted = false } = {}) {
    await expect(async () => {
      const path = await this.photoPath()
      const screenshot = painted ? (await this.photo.screenshot()).toString('base64') : null
      const difference = await this.photo.evaluate(async (img, { path, screenshot }) => {
        const thumbnail = async (picture) => {
          const bitmap = await createImageBitmap(picture, { resizeWidth: 8, resizeHeight: 12, resizeQuality: 'high' })
          const ctx = new OffscreenCanvas(8, 12).getContext('2d')
          ctx.drawImage(bitmap, 0, 0)
          return ctx.getImageData(0, 0, 8, 12).data
        }
        const { parent, name } = await window.locate(path)
        const real = await thumbnail(await (await parent.getFileHandle(name)).getFile())
        const shown = await thumbnail(screenshot ? await (await fetch(`data:image/png;base64,${screenshot}`)).blob() : img)
        return Math.max(...shown.map((value, i) => Math.abs(value - real[i])))
      }, { path, screenshot })
      expect(difference).toBeLessThan(18) // at most 10 for the same picture, at least 26 for two of open()
    }).toPass({ timeout: 5000 })
  }

  /** Names of the photos in the review, in the order they are shown. */
  async reviewNames() {
    await expect(this.reviewTitle).toBeVisible()
    return this.#gridNames()
  }

  /** Names of the photos in the trash screen, in the order they are shown. */
  async trashNames() {
    await expect(this.trashTitle).toBeVisible()
    return this.#gridNames()
  }

  async #gridNames() {
    const items = this.page.locator('.grid-item')
    await expect(items.getByRole('img')).toHaveCount(await items.count())
    return items.evaluateAll((items) => items.map((item) => {
      const folder = item.querySelector('.folder-path')?.textContent
      return [folder, item.querySelector('[role=img]').ariaLabel].filter(Boolean).join('/')
    }))
  }

  restoreButton(path) {
    const [name, ...folders] = path.split('/').reverse()
    const folderPath = this.page.locator('.folder-path')
    const exactly = new RegExp(`^${folders.reverse().join('/').replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}$`)
    return this.reviewItems
      .filter({ has: this.page.getByRole('img', { name, exact: true }) })
      .filter(folders.length > 0 ? { has: folderPath.filter({ hasText: exactly }) } : { hasNot: folderPath })
      .getByRole('button', { name: 'Restore' })
  }

  /**
   * The text of an element as it can really be read on screen, after scrolling to it: without what is outside of its box or
   * covered by something else, and with "…" in the place of a text that is cut with an ellipsis.
   */
  readableText(locator) {
    return locator.evaluate((element) => {
      element.scrollIntoView({ block: 'nearest' })
      const isCut = (node) => {
        for (let box = node.parentElement; element.contains(box); box = box.parentElement) {
          if (getComputedStyle(box).textOverflow === 'ellipsis' && box.scrollWidth > box.clientWidth) return true
        }
        return false
      }
      const range = document.createRange()
      const isReadable = (node, i) => {
        range.setStart(node, i)
        range.setEnd(node, i + 1)
        const { x, y, width, height } = [...range.getClientRects()].at(-1) ?? range.getBoundingClientRect()
        return [0.25, 0.75].every((part) => document.elementFromPoint(x + width / 2, y + height * part) === node.parentElement)
      }
      const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      let readable = ''
      while (texts.nextNode()) {
        const { currentNode: node } = texts
        if (isCut(node)) readable = `${readable.replace(/…$/, '')}…`
        else readable += node.data.split('').filter((_, i) => isReadable(node, i)).join('')
      }
      return readable
    })
  }

  // Each of these acts on the photo on screen, waits until it is gone and returns its path.
  tapDelete() { return this.#choose(() => this.deleteButton.tap()) }
  tapKeep() { return this.#choose(() => this.keepButton.tap()) }
  swipeRight() { return this.#choose(() => this.swipe(200)) }
  swipeLeft() { return this.#choose(() => this.swipe(-200)) }

  async #choose(action) {
    await expect(this.deleteButton).toBeEnabled() // the photo is visible
    await this.checkPhoto()
    const path = await this.photoPath()
    await action()
    await expect.poll(() => this.photoPath()).not.toBe(path)
    return path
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
