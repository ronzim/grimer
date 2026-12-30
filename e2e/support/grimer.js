import { expect, test as base } from '@playwright/test'

// As written in the user's folder: the name must not change, or the old trash is no longer found
export const TRASH_FOLDER = '_Grimer trash'

export { expect }

/** The part of contentOnDisk() about these names. */
export const pick = (content, names) => Object.fromEntries(names.map((name) => [name, content[name]]))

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
  /** Called while a dialog is open, before the answer. */
  onDialog = async () => {}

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
    this.moveToTrashButton = page.getByRole('button', { name: 'Move to trash' })
    this.openFolderButton = page.getByRole('button', { name: 'Open Folder' })
    this.trashButton = page.getByRole('button', { name: /^Trash \(\d+\)$/ })
    this.trashTitle = page.getByRole('heading', { name: 'Trash', exact: true })
    this.trashItems = page.locator('.grid-item')
    this.leaveTrashButton = page.getByRole('button', { name: '← Back', exact: true })
    this.restoreAllButton = page.getByRole('button', { name: 'Restore all' })
    this.emptyTrashButton = page.getByRole('button', { name: 'Empty trash' })

    page.on('dialog', async (dialog) => {
      this.dialogs.push(dialog.message())
      await this.onDialog()
      await (this.acceptDialogs ? dialog.accept() : dialog.dismiss())
    })
  }

  /** Fills the folder with one generated picture per name, then opens it in the app. */
  async open(names) {
    await this.page.goto('')
    await this.addPhotos(names)
    await this.openFolderButton.tap()
    await expect(this.photo).toBeVisible()
  }

  /** Reloads the app and opens the folder as it is. */
  async reopen() {
    await this.page.goto('')
    await this.openFolderButton.tap()
  }

  /** Adds one generated picture per name. The same name with another `hue` is a different picture. */
  async addPhotos(names, { hue = 0, inTrash = false, page = this.page } = {}) {
    await page.evaluate(async ({ names, hue, inTrash, trashFolder }) => {
      let folder = await navigator.storage.getDirectory()
      if (inTrash) folder = await folder.getDirectoryHandle(trashFolder)
      const canvas = document.createElement('canvas')
      canvas.width = 400
      canvas.height = 600
      const ctx = canvas.getContext('2d')
      ctx.font = '60px sans-serif'
      for (const [i, name] of names.entries()) {
        ctx.fillStyle = `hsl(${hue + i * 70}, 70%, 45%)`
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.fillStyle = 'white'
        ctx.fillText(name, 40, 300)
        const picture = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg'))
        const writable = await (await folder.getFileHandle(name, { create: true })).createWritable()
        await writable.write(picture)
        await writable.close()
      }
    }, { names, hue, inTrash, trashFolder: TRASH_FOLDER })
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

  /** Like contentOnDisk(), for the photos in the trash. */
  async trashOnDisk() {
    const content = await this.contentOnDisk({ inTrash: true })
    delete content['.nomedia']
    return content
  }

  /** Keeps a file in use, so the browser refuses to move or delete it. Returns the function that frees it. */
  async lockFile(name, { inTrash = false } = {}) {
    const writable = await this.page.evaluateHandle(async ({ name, inTrash, trashFolder }) => {
      let folder = await navigator.storage.getDirectory()
      if (inTrash) folder = await folder.getDirectoryHandle(trashFolder)
      return (await folder.getFileHandle(name)).createWritable()
    }, { name, inTrash, trashFolder: TRASH_FOLDER })
    return () => writable.evaluate((w) => w.abort())
  }

  /** Leaves only `bytes` of free space on the disk. Returns the function that puts it back. */
  async limitFreeSpace(bytes) {
    const cdp = await this.page.context().newCDPSession(this.page)
    const { origin, usage } = await this.page.evaluate(async () => ({ origin, ...await navigator.storage.estimate() }))
    await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: usage + bytes })
    return () => cdp.send('Storage.overrideQuotaForOrigin', { origin })
  }

  /** Name of the photo on screen. The folder order is up to the browser: read it, do not assume it. */
  photoName() {
    return this.photo.getAttribute('alt')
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
    return items.getByRole('img').evaluateAll((images) => images.map((img) => img.alt))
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
