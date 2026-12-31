import { expect, pick, test, TRASH_FOLDER, without } from './support/grimer'

/** Replaces a method of a browser class, for example with one that fails. Returns the function that puts it back. */
async function replaceMethod(page, className, method, replacement) {
  const repair = await page.evaluateHandle(({ className, method, replacement }) => {
    const { prototype } = window[className]
    const original = prototype[method]
    prototype[method] = new Function(`return ${replacement}`)()
    return () => { prototype[method] = original }
  }, { className, method, replacement: String(replacement) })
  return () => repair.evaluate((repair) => repair())
}

/** Makes each call to a method of a browser class wait. Returns the function that lets the first one go on, as soon as there is one. */
async function holdEach(page, className, method) {
  const letNextGo = await page.evaluateHandle(({ className, method }) => {
    const waiting = []
    const { prototype } = window[className]
    const original = prototype[method]
    prototype[method] = async function (...args) {
      await new Promise((resolve) => waiting.push(resolve))
      return original.apply(this, args)
    }
    return async () => {
      while (waiting.length === 0) await new Promise((resolve) => setTimeout(resolve))
      waiting.shift()()
    }
  }, { className, method })
  return () => letNextGo.evaluate((letNextGo) => letNextGo())
}

/** Opens in the app a folder with these photos that, unlike the one of the other tests, can disappear: with remove(). */
async function openSubfolder(grimer, names) {
  const { page } = grimer
  await page.goto('')
  await grimer.addPhotos(names)
  await page.evaluate(async (names) => {
    const root = await navigator.storage.getDirectory()
    const folder = await root.getDirectoryHandle('SD card', { create: true })
    for (const name of names) await (await root.getFileHandle(name)).move(folder)
    window.showDirectoryPicker = async () => folder
  }, names)
  await grimer.openFolderButton.tap()
  return {
    /** Like mark(), that looks for the photos in the other folder. */
    mark: async (count) => {
      const marked = []
      for (let i = 0; i < count; i++) {
        await expect(grimer.deleteButton).toBeEnabled()
        marked.push(await grimer.photoName())
        await grimer.deleteButton.tap()
        await expect(grimer.photo).not.toHaveAttribute('alt', marked.at(-1))
      }
      return marked
    },
    remove: () => page.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry('SD card', { recursive: true }))
  }
}

/** Marks the next `count` photos and returns their names. */
async function mark(grimer, count) {
  const names = []
  for (let i = 0; i < count; i++) names.push(await grimer.tapDelete())
  return names
}

const notMoved = (grimer) => grimer.reviewItems.filter({ hasText: 'Not moved' })

/** Checks that these photos, and no others, have the sign "Not moved" in the review. */
async function expectNotMoved(grimer, names) {
  await expect(notMoved(grimer)).toHaveCount(names.length)
  for (const name of names) await expect(notMoved(grimer).filter({ has: grimer.page.getByRole('img', { name, exact: true }) })).toHaveCount(1)
}

for (const way of ['move()', 'a copy']) {
  test(`a photo that was already gone is not an error, and the others are moved (with ${way})`, async ({ grimer, page }) => {
    if (way === 'a copy') await page.addInitScript(() => { delete FileSystemFileHandle.prototype.move })
    await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
    const all = await grimer.contentOnDisk()
    const [first, gone, last] = await mark(grimer, 3)
    const next = await grimer.photoName()
    await grimer.reviewButton.tap()
    await grimer.removePhoto(gone)

    await grimer.moveToTrashButton.tap()
    await expect(grimer.photo).toHaveAttribute('alt', next) // nothing is left in the review
    expect(grimer.dialogs).toEqual(['Moved 2 files to trash. 1 was already gone.'])
    await expect(grimer.counter).toHaveText('1 / 1')
    await expect(grimer.trashButton).toHaveText('Trash (2)')
    expect(await grimer.contentOnDisk()).toEqual(pick(all, [next]))
    expect(await grimer.trashOnDisk()).toEqual(pick(all, [first, last]))
  })
}

test('photos that cannot be moved are pointed out in the review until they are moved', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg', '6.jpg'])
  const all = await grimer.contentOnDisk()
  const [first, moved, gone, alsoGone, last] = await mark(grimer, 5)
  const next = await grimer.photoName()
  const free = [await grimer.lockFile(first), await grimer.lockFile(last)]
  await grimer.removePhoto(gone)
  await grimer.removePhoto(alsoGone)

  await grimer.reviewButton.tap()
  await expectNotMoved(grimer, [])
  await grimer.moveToTrashButton.tap()
  await expect(grimer.reviewItems).toHaveCount(2)
  expect(grimer.dialogs).toEqual(['Moved 1 files to trash. 2 were already gone. Failed: 2'])
  expect(await grimer.reviewNames()).toEqual([first, last])
  await expectNotMoved(grimer, [first, last])
  expect(await grimer.contentOnDisk()).toEqual(pick(all, [first, last, next].sort()))
  expect(await grimer.trashOnDisk()).toEqual(pick(all, [moved]))

  // The second time one of them can be moved
  await free[0]()
  await expect(grimer.moveToTrashButton).toBeEnabled()
  await grimer.moveToTrashButton.tap()
  await expect(grimer.reviewItems).toHaveCount(1)
  expect(grimer.dialogs.at(-1)).toBe('Moved 1 files to trash. Failed: 1')
  await expectNotMoved(grimer, [last])
  expect(await grimer.contentOnDisk()).toEqual(pick(all, [last, next].sort()))
  expect(await grimer.trashOnDisk()).toEqual(pick(all, [first, moved]))

  // And then the other one
  await free[1]()
  await expect(grimer.moveToTrashButton).toBeEnabled()
  await grimer.moveToTrashButton.tap()
  await expect(grimer.photo).toHaveAttribute('alt', next)
  expect(grimer.dialogs.at(-1)).toBe('Moved 1 files to trash.')
  expect(await grimer.contentOnDisk()).toEqual(pick(all, [next]))
  expect(await grimer.trashOnDisk()).toEqual(pick(all, [first, moved, last]))
})

test('"Restore" and "Undo" take the sign away: a new choice starts from scratch', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
  const all = await grimer.contentOnDisk()
  const [restored, undone] = await mark(grimer, 2)
  const free = [await grimer.lockFile(restored), await grimer.lockFile(undone)]
  await grimer.reviewButton.tap()
  await grimer.moveToTrashButton.tap()
  await expectNotMoved(grimer, [restored, undone])

  await grimer.restoreButton(restored).tap()
  expect(await grimer.reviewNames()).toEqual([undone])
  await expectNotMoved(grimer, [undone])
  await grimer.backButton.tap()
  await grimer.undoButton.tap()
  expect(await grimer.tapDelete()).toBe(undone)
  const alsoMarked = await grimer.tapDelete()
  await grimer.reviewButton.tap()
  expect(await grimer.reviewNames()).toEqual([undone, alsoMarked])
  await expectNotMoved(grimer, [])

  for (const freeIt of free) await freeIt()
  await grimer.moveToTrashButton.tap()
  await expect(grimer.trashButton).toHaveText('Trash (2)')
  expect(await grimer.contentOnDisk()).toEqual(without(all, [undone, alsoMarked]))
  expect(await grimer.trashOnDisk()).toEqual(pick(all, [undone, alsoMarked]))
})

test('the sign can be read also on a photo that cannot be shown and on a video', async ({ grimer, page }) => {
  await page.goto('')
  await grimer.addPhotos(['IMG_20261230_104512.jpg', 'b.webm'])
  await page.evaluate(async () => {
    const writable = await (await (await navigator.storage.getDirectory()).getFileHandle('IMG_20261230_104512.jpg')).createWritable()
    await writable.write('not a picture')
    await writable.close()
  })
  await grimer.openFolderButton.tap()
  for (const counter of ['1 / 2', '2 / 2']) {
    await expect(grimer.counter).toHaveText(counter)
    await expect(grimer.deleteButton).toBeEnabled()
    await grimer.deleteButton.tap()
  }
  await expect(grimer.reviewTitle).toBeVisible()
  for (const name of await grimer.filesOnDisk()) await grimer.lockFile(name)
  await grimer.moveToTrashButton.tap()
  await expect(notMoved(grimer)).toHaveCount(2)

  const video = grimer.reviewItems.filter({ has: page.getByRole('img', { name: 'b.webm' }) })
  const broken = grimer.reviewItems.filter({ hasText: 'Cannot show IMG_20261230_104512.jpg' })
  await expect(video.locator('.video-sign')).toBeVisible()
  await expect(broken).toBeVisible()
  for (const [item, neighbours] of [[video, ['.video-sign']], [broken, ['.error']]]) {
    const isReadable = await item.evaluate((item, neighbours) => {
      const textOf = (element) => {
        const range = document.createRange()
        range.selectNodeContents(element)
        return range.getBoundingClientRect()
      }
      const sign = [...item.querySelectorAll('*')].find((element) => element.textContent === 'Not moved')
      const box = sign.getBoundingClientRect()
      const tile = item.getBoundingClientRect()
      const isInside = box.left >= tile.left && box.top >= tile.top && box.right <= tile.right && box.bottom <= tile.bottom
      const isOnTop = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === sign
      const isApart = neighbours.every((selector) => {
        const element = item.querySelector(selector)
        const other = element instanceof SVGElement ? element.getBoundingClientRect() : textOf(element)
        return box.right <= other.left || other.right <= box.left || box.bottom <= other.top || other.bottom <= box.top
      })
      return { isInside, isOnTop, isApart }
    }, neighbours)
    expect(isReadable).toEqual({ isInside: true, isOnTop: true, isApart: true })
  }
})

test.describe('a photo is already gone only if the disk confirms it: otherwise it stays in the review', () => {
  test('the photos cannot be read', async ({ grimer, page }) => {
    await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
    const all = await grimer.contentOnDisk()
    const marked = await mark(grimer, 2)
    await grimer.reviewButton.tap()
    await expect(grimer.moveToTrashButton).toBeEnabled()
    const refuse = async () => { throw new DOMException('', 'NotAllowedError') }
    const repairs = [
      await replaceMethod(page, 'FileSystemFileHandle', 'move', refuse),
      await replaceMethod(page, 'FileSystemFileHandle', 'getFile', refuse)
    ]
    await grimer.moveToTrashButton.tap()
    await expect.poll(() => grimer.dialogs).toEqual(['Moved 0 files to trash. Failed: 2'])
    await expectNotMoved(grimer, marked)

    for (const repair of repairs) await repair()
    expect(await grimer.contentOnDisk()).toEqual(all)
    expect(await grimer.trashOnDisk()).toEqual({})
    await grimer.moveToTrashButton.tap()
    await expect(grimer.trashButton).toHaveText('Trash (2)')
    expect(await grimer.trashOnDisk()).toEqual(pick(all, marked))
  })

  test('they look gone, but the folder cannot be read', async ({ grimer, page }) => {
    await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
    const all = await grimer.contentOnDisk()
    const marked = await mark(grimer, 2)
    await grimer.reviewButton.tap()
    await expect(grimer.moveToTrashButton).toBeEnabled()
    const notFound = async () => { throw new DOMException('', 'NotFoundError') }
    const repairs = [
      await replaceMethod(page, 'FileSystemFileHandle', 'move', notFound),
      await replaceMethod(page, 'FileSystemFileHandle', 'getFile', notFound),
      await replaceMethod(page, 'FileSystemDirectoryHandle', 'values', () => { throw new DOMException('', 'NotReadableError') })
    ]
    await grimer.moveToTrashButton.tap()
    await expect.poll(() => grimer.dialogs).toEqual(['Moved 0 files to trash. Failed: 2'])
    await expectNotMoved(grimer, marked)

    // The folder can be read again, and the photos are in it
    await repairs.pop()()
    await expect(grimer.moveToTrashButton).toBeEnabled()
    await grimer.moveToTrashButton.tap()
    await expect.poll(() => grimer.dialogs).toHaveLength(2)
    expect(grimer.dialogs.at(-1)).toBe('Moved 0 files to trash. Failed: 2')
    await expectNotMoved(grimer, marked)
    for (const repair of repairs) await repair()
    expect(await grimer.contentOnDisk()).toEqual(all)
  })

  test('the whole folder has disappeared: the review and the trash stay as they were', async ({ grimer }) => {
    const folder = await openSubfolder(grimer, ['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
    await folder.mark(1)
    await grimer.reviewButton.tap()
    await grimer.moveToTrashButton.tap()
    await expect(grimer.trashButton).toHaveText('Trash (1)')
    const marked = await folder.mark(2)
    const next = await grimer.photoName()
    await grimer.reviewButton.tap()
    await grimer.reviewNames()
    await folder.remove()

    await grimer.moveToTrashButton.tap()
    await expect.poll(() => grimer.dialogs.at(-1)).toBe('Moved 0 files to trash. Failed: 2')
    await expectNotMoved(grimer, marked)
    await grimer.backButton.tap()
    await expect(grimer.counter).toHaveText('3 / 3')
    await expect(grimer.media).toHaveText(`${next}Preview not available`)
    await expect(grimer.reviewButton).toHaveText('Review 2 marked')
    await expect(grimer.trashButton).toHaveText('Trash (1)')

    await grimer.trashButton.tap()
    await expect(grimer.trashItems).toHaveCount(1)
    await grimer.restoreAllButton.tap()
    await expect.poll(() => grimer.dialogs.at(-1)).toBe('Restored 0 files. Failed: 1')
    await grimer.emptyTrashButton.tap()
    await expect.poll(() => grimer.dialogs.at(-1)).toBe('The trash cannot be read, so nothing was deleted. Check it and try again.')
    await expect(grimer.trashItems).toHaveCount(1)
    await grimer.leaveTrashButton.tap()
    await expect(grimer.trashButton).toHaveText('Trash (1)')
  })
})

test.describe('in the trash', () => {
  /** Opens the trash with some photos in it, and returns their names and the initial content of the folder. */
  async function openTrash(grimer, count) {
    await grimer.open(Array.from({ length: count + 1 }, (_, i) => `${i + 1}.jpg`))
    const all = await grimer.contentOnDisk()
    const trashed = await mark(grimer, count)
    await grimer.reviewButton.tap()
    await grimer.moveToTrashButton.tap()
    await grimer.trashButton.tap()
    expect(await grimer.trashNames()).toEqual(trashed)
    grimer.dialogs.length = 0
    return { all, trashed }
  }

  const removeFromTrash = (page, name) => page.evaluate(async ({ name, trashFolder }) => {
    await (await (await navigator.storage.getDirectory()).getDirectoryHandle(trashFolder)).removeEntry(name)
  }, { name, trashFolder: TRASH_FOLDER })

  test('"Restore all" tells which photos were already gone from the ones that cannot be restored', async ({ grimer, page }) => {
    const { all, trashed: [gone, locked] } = await openTrash(grimer, 3)
    await removeFromTrash(page, gone)
    const unlock = await grimer.lockFile(locked, { inTrash: true })
    await grimer.restoreAllButton.tap()
    await expect.poll(() => grimer.dialogs).toEqual(['Restored 1 files. 1 was already gone. Failed: 1'])
    expect(await grimer.trashNames()).toEqual([locked])
    expect(await grimer.trashOnDisk()).toEqual(pick(all, [locked]))
    expect(await grimer.contentOnDisk()).toEqual(without(all, [gone, locked]))

    await unlock()
    await grimer.restoreAllButton.tap()
    await expect(grimer.trashItems).toHaveCount(0)
    expect(grimer.dialogs).toHaveLength(1)
    expect(await grimer.contentOnDisk()).toEqual(without(all, [gone]))
  })

  test('a photo that disappears while the trash is being emptied is not an error', async ({ grimer, page }) => {
    const { all, trashed: [first, gone, last] } = await openTrash(grimer, 3)
    const letNextGo = await holdEach(page, 'FileSystemDirectoryHandle', 'removeEntry')
    await grimer.emptyTrashButton.tap()
    await expect(page.getByText('Deleting 1 of 3...')).toBeVisible()
    await page.evaluate(async ({ name, trashFolder }) => { // move(), because removeEntry() is waiting
      const root = await navigator.storage.getDirectory()
      await (await (await root.getDirectoryHandle(trashFolder)).getFileHandle(name)).move(root, 'elsewhere.jpg')
    }, { name: gone, trashFolder: TRASH_FOLDER })
    await letNextGo()
    await expect(page.getByText('Deleting 3 of 3...')).toBeVisible()
    await letNextGo()
    await expect(grimer.trashItems).toHaveCount(0)
    expect(grimer.dialogs.slice(1)).toEqual(['Deleted 2 files. 1 was already gone.'])
    expect(await grimer.trashOnDisk()).toEqual({})
    expect(await grimer.contentOnDisk()).toEqual({ ...without(all, [first, gone, last]), 'elsewhere.jpg': all[gone] })
  })

  for (const [what, className, method] of [
    ['the trash', 'FileSystemDirectoryHandle', 'getDirectoryHandle'],
    ['its photos', 'FileSystemFileHandle', 'getFile']
  ]) {
    test(`"Empty trash" says when it cannot read ${what}, and deletes nothing`, async ({ grimer, page }) => {
      const { all, trashed } = await openTrash(grimer, 2)
      const repair = await replaceMethod(page, className, method, async () => { throw new DOMException('', 'NotAllowedError') })
      await grimer.emptyTrashButton.tap()
      await expect.poll(() => grimer.dialogs.at(-1)).toBe('The trash cannot be read, so nothing was deleted. Check it and try again.')
      await repair()
      expect(await grimer.trashOnDisk()).toEqual(pick(all, trashed))
      await expect(grimer.trashItems).toHaveCount(2)

      // Now it can be read
      await grimer.leaveTrashButton.tap()
      await grimer.trashButton.tap()
      expect(await grimer.trashNames()).toEqual(trashed)
      await grimer.emptyTrashButton.tap()
      await expect(grimer.trashItems).toHaveCount(0)
      expect(await grimer.trashOnDisk()).toEqual({})
      expect(await grimer.contentOnDisk()).toEqual(without(all, trashed))
    })
  }
})

test.describe('the progress grows, and meanwhile nothing else can be done', () => {
  /** Lets the calls to a method go on one at a time, checking the progress and the buttons at each one. */
  async function expectSteps(grimer, action, count, letNextGo) {
    const { page } = grimer
    const enabledButtons = page.getByRole('button', { disabled: false })
    for (let i = 1; i <= count; i++) {
      await expect(page.locator('footer p')).toHaveText(`${action} ${i} of ${count}...`)
      expect(await page.getByRole('button').count()).toBeGreaterThan(count) // a "Restore" for each photo, and the others
      await expect(enabledButtons).toHaveCount(0)
      await letNextGo()
    }
  }

  test('while moving to the trash and restoring', async ({ grimer, page }) => {
    await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
    const all = await grimer.contentOnDisk()
    const marked = await mark(grimer, 3)
    const moveNext = await holdEach(page, 'FileSystemFileHandle', 'move')
    await page.evaluate(() => {
      window.saves = 0
      const { put } = IDBObjectStore.prototype
      IDBObjectStore.prototype.put = function (...args) {
        window.saves++
        return put.apply(this, args)
      }
    })

    await grimer.reviewButton.tap()
    await grimer.moveToTrashButton.tap()
    await expectSteps(grimer, 'Moving', 3, moveNext)
    await expect(grimer.trashButton).toHaveText('Trash (3)')
    expect(await grimer.trashOnDisk()).toEqual(pick(all, marked))
    expect(await grimer.contentOnDisk()).toEqual(without(all, marked))
    expect(await page.evaluate(() => window.saves)).toBe(1) // at the end, and not at every file

    await grimer.trashButton.tap()
    await grimer.restoreAllButton.tap()
    await expectSteps(grimer, 'Restoring', 3, moveNext)
    await expect(grimer.trashItems).toHaveCount(0)
    expect(await grimer.trashOnDisk()).toEqual({})
    expect(await grimer.contentOnDisk()).toEqual(all)
  })

  test('while emptying the trash', async ({ grimer, page }) => {
    await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
    const all = await grimer.contentOnDisk()
    const marked = await mark(grimer, 2)
    await grimer.reviewButton.tap()
    await grimer.moveToTrashButton.tap()
    await grimer.trashButton.tap()
    const deleteNext = await holdEach(page, 'FileSystemDirectoryHandle', 'removeEntry')
    await grimer.emptyTrashButton.tap()
    await expectSteps(grimer, 'Deleting', 2, deleteNext)
    await expect(grimer.trashItems).toHaveCount(0)
    expect(await grimer.trashOnDisk()).toEqual({})
    expect(await grimer.contentOnDisk()).toEqual(without(all, marked))
  })

  test('the text stays until the end, also while the folder is read again after an error', async ({ grimer, page }) => {
    await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
    const [moved, locked] = await mark(grimer, 2)
    const left = (await grimer.filesOnDisk()).filter((name) => name !== moved)
    await grimer.lockFile(locked)
    await grimer.reviewButton.tap()
    const openTrashNext = await holdEach(page, 'FileSystemDirectoryHandle', 'getDirectoryHandle')
    const text = page.locator('footer p')
    await grimer.moveToTrashButton.tap()
    await openTrashNext()
    await expect.poll(() => grimer.filesOnDisk()).toEqual(left)
    await page.waitForTimeout(300) // now the photos are done, and the app waits to read the trash
    await expect(text).toHaveText('Moving 2 of 2...')
    await openTrashNext()
    await expect(text).toHaveText(/^1 item selected/)
    expect(grimer.dialogs).toEqual(['Moved 1 files to trash. Failed: 1'])
  })
})
