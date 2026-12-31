import { expect, pick, test as grimerTest, TRASH_FOLDER, without } from './support/grimer'
import { inProfile } from './support/profile'

const test = grimerTest.extend(inProfile)

// Four different photos with the same name. The app shows them from the last one
const SAME_NAME = ['a.jpg', 'Trips/a.jpg', 'Trips/Rome/a.jpg', 'Home/a.jpg']
const NEWEST_FIRST = SAME_NAME.toReversed()

const inTrash = (path) => `${TRASH_FOLDER}/${path}`

/** Files and folders in the folder, with the content of the files, after these ones have been moved to the trash. */
const afterMoving = (tree, paths) => ({
  ...without(tree, paths),
  ...Object.fromEntries(paths.map((path) => [inTrash(path), tree[path]]))
})

/** Checks every file in the folder and in its trash. The folders are ignored. */
async function expectFiles(grimer, expected) {
  const onlyFiles = (tree) => without(tree, Object.keys(tree).filter((path) => path.endsWith('/') || path === inTrash('.nomedia')))
  expect(onlyFiles(await grimer.treeOnDisk())).toEqual(onlyFiles(expected))
}

/** The folders, without the trash, or only the ones in the trash. */
const foldersOnDisk = async (grimer, { ofTrash = false } = {}) => Object.keys(await grimer.treeOnDisk())
  .filter((path) => path.endsWith('/') && path.startsWith(inTrash('')) === ofTrash && path !== inTrash(''))

/** Marks these photos and keeps all the others, checking that they come in this order. The review opens at the end. */
async function judge(grimer, order, marked) {
  for (const path of order) {
    await expect.poll(() => grimer.photoPath()).toBe(path)
    await (marked.includes(path) ? grimer.tapDelete() : grimer.tapKeep())
  }
}

/** Moves the marked photos to the trash, and opens it. */
async function moveToTrash(grimer) {
  await grimer.moveToTrashButton.tap()
  await grimer.trashButton.tap()
  await grimer.trashNames()
}

test.describe('photos with the same name in different folders: only the chosen one is touched', () => {
  for (const chosen of SAME_NAME) {
    test(`${chosen}: to the trash, back, and deleted for good`, async ({ grimer }) => {
      await grimer.open(SAME_NAME, { withSubfolders: true })
      const all = await grimer.treeOnDisk()
      expect(new Set(Object.values(pick(all, SAME_NAME))).size).toBe(4)

      await judge(grimer, NEWEST_FIRST, [chosen])
      expect(await grimer.reviewNames()).toEqual([chosen])
      await moveToTrash(grimer)
      expect(await grimer.trashNames()).toEqual([chosen])
      await expectFiles(grimer, afterMoving(all, [chosen]))

      await grimer.restoreButton(chosen).tap()
      await expect(grimer.trashItems).toHaveCount(0)
      await expectFiles(grimer, all)

      await grimer.leaveTrashButton.tap()
      await grimer.openFolderButton.tap()
      await judge(grimer, NEWEST_FIRST, [chosen])
      await moveToTrash(grimer)
      await grimer.emptyTrashButton.tap()
      await expect(grimer.trashItems).toHaveCount(0)
      await expectFiles(grimer, without(all, [chosen]))
      expect(grimer.dialogs.at(-1)).toMatch(/^Permanently delete 1 items/)
    })
  }

  test('"Undo" takes away the choice on the last one, and "Restore" in the review on the one that is tapped', async ({ grimer }) => {
    await grimer.open(SAME_NAME, { withSubfolders: true })
    const all = await grimer.treeOnDisk()
    const [first, undone, restored, last] = NEWEST_FIRST
    await grimer.tapDelete()
    await grimer.tapDelete()
    await grimer.undoButton.tap()
    await expect(grimer.reviewButton).toHaveText('Review 1 marked')
    expect(await grimer.tapKeep()).toBe(undone)
    expect(await grimer.tapDelete()).toBe(restored)
    expect(await grimer.tapDelete()).toBe(last)

    expect(await grimer.reviewNames()).toEqual([first, restored, last])
    await grimer.restoreButton(restored).tap()
    expect(await grimer.reviewNames()).toEqual([first, last])
    await moveToTrash(grimer)
    await expectFiles(grimer, afterMoving(all, [first, last]))
  })

  test('in the trash "Restore" is about one of them, and "Restore all" puts each one in its folder', async ({ grimer }) => {
    await grimer.open(SAME_NAME, { withSubfolders: true })
    const all = await grimer.treeOnDisk()
    await judge(grimer, NEWEST_FIRST, SAME_NAME)
    await moveToTrash(grimer)
    expect((await grimer.trashNames()).sort()).toEqual(SAME_NAME.toSorted())
    await expectFiles(grimer, afterMoving(all, SAME_NAME))

    await grimer.restoreButton('Trips/a.jpg').tap()
    await expect(grimer.trashItems).toHaveCount(3)
    await expectFiles(grimer, afterMoving(all, SAME_NAME.filter((path) => path !== 'Trips/a.jpg')))
    await grimer.restoreAllButton.tap()
    await expect(grimer.trashItems).toHaveCount(0)
    await expectFiles(grimer, all)
    expect(grimer.dialogs).toEqual(['Moved 4 files to trash.'])
  })

  test('"Resume" finds the same photo, and marks only the ones that were marked', async ({ grimer, page }) => {
    await grimer.open(SAME_NAME, { withSubfolders: true })
    const all = await grimer.treeOnDisk()
    const [kept, marked, next, last] = NEWEST_FIRST
    await grimer.tapKeep()
    await grimer.tapDelete()

    // The session keeps its own choice about the subfolders
    await page.goto('')
    await grimer.includeSubfolders.uncheck()
    await grimer.resumeButton.tap()
    await expect(grimer.counter).toHaveText('3 / 4')
    await expect.poll(() => grimer.photoPath()).toBe(next)
    await grimer.undoButton.tap()
    await grimer.undoButton.tap()
    expect(await grimer.tapKeep()).toBe(kept)
    expect(await grimer.tapDelete()).toBe(marked)
    await grimer.resume()
    expect([await grimer.tapKeep(), await grimer.tapKeep()]).toEqual([next, last])
    expect(await grimer.reviewNames()).toEqual([marked])
    await moveToTrash(grimer)
    await expectFiles(grimer, afterMoving(all, [marked]))
  })

  test('one is replaced, or gone, while the app is closed: the choice does not pass to another one', async ({ grimer, page }) => {
    await grimer.open(SAME_NAME, { withSubfolders: true })
    const [replaced, gone, marked, next] = NEWEST_FIRST
    for (let i = 0; i < 3; i++) await grimer.tapDelete()
    await page.goto('')
    await grimer.removePhoto(gone)
    await grimer.addPhotos([replaced], { hue: 180 })
    const all = await grimer.treeOnDisk()
    await grimer.resumeButton.tap()
    await expect(grimer.counter).toHaveText('2 / 3')
    expect([await grimer.tapKeep(), await grimer.tapKeep()]).toEqual([replaced, next])
    expect(await grimer.reviewNames()).toEqual([marked])
    await moveToTrash(grimer)
    await expectFiles(grimer, afterMoving(all, [marked]))
  })

  for (const [gone, left] of [['a.jpg', 'Trips/a.jpg'], ['Trips/a.jpg', 'a.jpg']]) {
    test(`${gone} was already gone, and ${left} is not taken for it`, async ({ grimer }) => {
      await grimer.open(['a.jpg', 'Trips/a.jpg', 'Trips/b.jpg'], { withSubfolders: true })
      await judge(grimer, ['Trips/b.jpg', 'Trips/a.jpg', 'a.jpg'], [gone, 'Trips/b.jpg'])
      await grimer.removePhoto(gone)
      const all = await grimer.treeOnDisk()
      await grimer.moveToTrashButton.tap()
      await expect(grimer.trashButton).toHaveText('Trash (1)')
      expect(grimer.dialogs).toEqual(['Moved 1 files to trash. 1 was already gone.'])
      await expectFiles(grimer, afterMoving(all, ['Trips/b.jpg']))
    })
  }

  test('the next one is preloaded, and shown without reading it again', async ({ grimer, page }) => {
    await page.goto('')
    await grimer.addPhotos(SAME_NAME)
    await page.evaluate(() => {
      window.reads = 0
      const { getFile } = FileSystemFileHandle.prototype
      FileSystemFileHandle.prototype.getFile = function () {
        window.reads++
        return getFile.call(this)
      }
    })
    const reads = () => page.evaluate(() => window.reads)
    await grimer.includeSubfolders.check()
    await grimer.openFolderButton.tap()
    for (const [i, path] of NEWEST_FIRST.entries()) {
      await expect.poll(() => grimer.photoPath()).toBe(path)
      await expect(grimer.deleteButton).toBeEnabled()
      await expect.poll(reads).toBe(SAME_NAME.length + Math.min(i + 2, SAME_NAME.length)) // the first ones are for the dates
      await grimer.keepButton.tap()
    }
    await expect(grimer.allDone).toBeVisible()
    expect(await reads()).toBe(2 * SAME_NAME.length)
  })

  test('one cannot be moved: it is the only one with the sign, and the only one left', async ({ grimer }) => {
    await grimer.open(SAME_NAME, { withSubfolders: true })
    const all = await grimer.treeOnDisk()
    const locked = 'Trips/a.jpg'
    const free = await grimer.lockFile(locked)
    await judge(grimer, NEWEST_FIRST, SAME_NAME)
    await grimer.moveToTrashButton.tap()
    await expect(grimer.reviewItems).toHaveCount(1)
    expect(grimer.dialogs).toEqual(['Moved 3 files to trash. Failed: 1'])
    expect(await grimer.reviewNames()).toEqual([locked])
    await expectFiles(grimer, afterMoving(all, SAME_NAME.filter((path) => path !== locked)))
    await free()
    await grimer.moveToTrashButton.tap()
    await expect(grimer.trashButton).toHaveText('Trash (4)')
    await expectFiles(grimer, afterMoving(all, SAME_NAME))
  })

  test('in the trash one is gone and one cannot be restored: the message tells them apart', async ({ grimer }) => {
    await grimer.open(SAME_NAME, { withSubfolders: true })
    const all = await grimer.treeOnDisk()
    const [locked, gone, ...restored] = SAME_NAME
    await judge(grimer, NEWEST_FIRST, SAME_NAME)
    await moveToTrash(grimer)
    await grimer.lockFile(locked, { inTrash: true })
    await grimer.removePhoto(inTrash(gone))
    await grimer.restoreAllButton.tap()
    await expect.poll(() => grimer.dialogs.at(-1)).toBe('Restored 2 files. 1 was already gone. Failed: 1')
    expect(await grimer.trashNames()).toEqual([locked])
    await expectFiles(grimer, { ...pick(all, restored), [inTrash(locked)]: all[locked] })
  })

  test('without move(): the copies go in the right folders too', async ({ grimer, page }) => {
    await page.addInitScript(() => { delete FileSystemFileHandle.prototype.move })
    await grimer.open(SAME_NAME, { withSubfolders: true })
    const all = await grimer.treeOnDisk()
    const marked = ['a.jpg', 'Trips/Rome/a.jpg']
    await judge(grimer, NEWEST_FIRST, marked)
    await moveToTrash(grimer)
    await expectFiles(grimer, afterMoving(all, marked))
    await grimer.restoreAllButton.tap()
    await expect(grimer.trashItems).toHaveCount(0)
    await expectFiles(grimer, all)
  })
})

test('three levels of folders; hidden folders and the trash of a subfolder are never shown nor touched', async ({ grimer }) => {
  const shown = ['1.jpg', 'A/2.jpg', 'A/B/3.jpg', 'A/B/C/4.jpg']
  const hidden = ['.thumbnails/5.jpg', 'A/.thumbnails/6.jpg', `A/${TRASH_FOLDER}/7.jpg`, `A/B/${TRASH_FOLDER}/C/8.jpg`]
  await grimer.page.goto('')
  await grimer.addFile('A/B/photo.heic', 'x')
  await grimer.addFile('A/.thumbnails/photo.heic', 'x')
  await grimer.open([...shown, ...hidden], { withSubfolders: true })
  const all = await grimer.treeOnDisk()
  await expect(grimer.counter).toHaveText('1 / 4')
  await expect(grimer.skipped).toHaveText('Skipped 1 file: 1 HEIC')

  await judge(grimer, shown.toReversed(), shown)
  await moveToTrash(grimer)
  expect((await grimer.trashNames()).sort()).toEqual(shown)
  await expectFiles(grimer, afterMoving(all, shown))
  await grimer.restoreButton('A/B/C/4.jpg').tap()
  await expect(grimer.trashItems).toHaveCount(3)
  await grimer.emptyTrashButton.tap()
  await expect(grimer.trashItems).toHaveCount(0)
  await expectFiles(grimer, without(all, shown.slice(0, 3)))
  expect(await foldersOnDisk(grimer)).toEqual(Object.keys(all).filter((path) => path.endsWith('/')))
})

test('without "Include subfolders" only the photos directly in the folder are shown; the choice stays after a reload', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', 'Trips/2.jpg', '3.jpg'])
  const all = await grimer.treeOnDisk()
  await expect(grimer.counter).toHaveText('1 / 2')
  await expect(grimer.skipped).toBeHidden()
  await expect(grimer.folderSign).toBeHidden()
  await judge(grimer, ['3.jpg', '1.jpg'], ['3.jpg'])
  await moveToTrash(grimer)
  await expectFiles(grimer, afterMoving(all, ['3.jpg']))

  // In the last screen it is for the next folder
  await grimer.leaveTrashButton.tap()
  await expect(grimer.includeSubfolders).not.toBeChecked()
  await grimer.includeSubfolders.check()
  await expect(grimer.allDone).toBeVisible()
  await page.goto('')
  await expect(grimer.includeSubfolders).toBeChecked()
  await grimer.openFolderButton.tap()
  await judge(grimer, ['Trips/2.jpg', '1.jpg'], [])

  await grimer.includeSubfolders.uncheck()
  await page.goto('')
  await expect(grimer.includeSubfolders).not.toBeChecked()
})

test('the subfolder of the photo is shown while swiping, and a swipe can start on it', async ({ grimer }) => {
  const long = 'A long name for a folder/And another one inside it/Rome'
  await grimer.open(['1.jpg', `${long}/2.jpg`], { withSubfolders: true })
  await expect(grimer.folderSign).toHaveText(long)
  const { x, y, width, height } = await grimer.folderSign.boundingBox()
  const card = await grimer.media.boundingBox()
  expect(x).toBeGreaterThan(card.x)
  expect(x + width).toBeLessThan(card.x + card.width)
  await grimer.drag([x + 20, y + height / 2], [x + 220, y + height / 2], { pause: 100 })
  await expect(grimer.reviewButton).toHaveText('Review 1 marked')
  await expect(grimer.photo).toHaveAttribute('alt', '1.jpg')
  await expect(grimer.folderSign).toBeHidden()
  await grimer.reviewButton.tap()
  await expect(grimer.gridPaths).toHaveText(long)
})

test.describe('on a small phone the names of the folders can really be read', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  const NAME = 'VID-20261224-WA0001.mp4' // the browser cannot show any of them, so only the folders tell them apart
  const LONG_NAME = 'x'.repeat(120)
  const FOLDERS = [
    'Trips',
    'WhatsApp/Media/WhatsApp Video', 'WhatsApp Business/Media/WhatsApp Video',
    'صور العائلة/رحلة روما/الأول', 'صور العائلة/رحلة روما/الثاني',
    'صور العائلة والأصدقاء في الصيف/رحلة روما مع الجميع/الأول', 'صور العائلة والأصدقاء في الصيف/رحلة روما مع الجميع/الثاني',
    'صور/2026', '2026/صور', // each name goes in its own direction, but their order is always the same
    'A long name for a folder/And another one inside it/Rome', 'A long name for a folder/And another one inside it/صور',
    `${'A long name for a folder/'.repeat(6)}${LONG_NAME}`
  ]

  const openAll = async (grimer) => {
    await grimer.page.goto('')
    await grimer.addFile(NAME, 'in no subfolder')
    for (const folder of FOLDERS) await grimer.addFile(`${folder}/${NAME}`, folder)
    await grimer.includeSubfolders.check()
    await grimer.openFolderButton.tap()
  }

  test('in the review and in the trash to the end, so two files are never alike', async ({ grimer }) => {
    await openAll(grimer)
    const all = [...FOLDERS, ''].sort()
    for (let i = 0; i < all.length; i++) {
      await expect(grimer.counter).toHaveText(`${i + 1} / ${all.length}`)
      await expect(grimer.deleteButton).toBeEnabled()
      await grimer.deleteButton.tap()
    }

    /** Checks that nothing is covered on any tile, and returns the folders as they are read. */
    const readFolders = async () => {
      const folders = []
      for (const tile of await grimer.reviewItems.all()) {
        await tile.evaluate((tile) => tile.scrollIntoView()) // or it would stay "Loading..."
        expect(await grimer.readableText(tile.getByText('Cannot show'))).toBe(`Cannot show ${NAME}`)
        expect(await grimer.readableText(tile.getByRole('button'))).toBe('Restore')
        for (const sign of await tile.getByText('Not moved').all()) expect(await grimer.readableText(sign)).toBe('Not moved')
        const [folder] = await tile.locator('.folder-path').all()
        folders.push(folder ? await grimer.readableText(folder) : '')
      }
      return folders.sort()
    }

    expect(await readFolders()).toEqual(all)
    for (const [first, second] of [['صور', '2026'], ['2026', 'صور']]) {
      const path = grimer.gridPaths.and(grimer.page.getByText(`${first}/${second}`, { exact: true }))
      const [{ x: left }, { x: right }] = await Promise.all([first, second].map((name) => path.getByText(name, { exact: true }).boundingBox()))
      expect(left).toBeLessThan(right)
    }
    const unlock = []
    for (const folder of FOLDERS) unlock.push(await grimer.lockFile(`${folder}/${NAME}`))
    await grimer.moveToTrashButton.tap()
    await expect(grimer.reviewItems.getByText('Not moved')).toHaveCount(FOLDERS.length)
    expect(await readFolders()).toEqual(FOLDERS.toSorted())
    for (const unlockIt of unlock) await unlockIt()
    await grimer.moveToTrashButton.tap()
    await grimer.trashButton.tap()
    await expect(grimer.trashItems).toHaveCount(all.length)
    expect(await readFolders()).toEqual(all)
  })

  test('while swiping at least the last one, unless it is too long by itself', async ({ grimer }) => {
    await openAll(grimer)
    for (const folder of FOLDERS.toReversed()) {
      await expect(grimer.folderSign).toHaveText(folder)
      const last = folder.split('/').at(-1)
      const expected = folder.length < 30 ? [folder] : last === LONG_NAME ? ['…'] : [folder, `…/${last}`]
      expect(expected).toContain(await grimer.readableText(grimer.folderSign))
      const sign = await grimer.folderSign.boundingBox()
      const card = await grimer.card.boundingBox()
      expect(sign.x).toBeGreaterThan(card.x)
      expect(sign.x + sign.width).toBeLessThan(card.x + card.width)
      expect(sign.height).toBeLessThan(30) // one line, not to cover the photo
      await grimer.keepButton.tap()
    }
  })

  test('the photos stay square and aligned, and the ones in no subfolder have nothing more', async ({ grimer }) => {
    const photos = ['1.jpg', `${FOLDERS[2]}/2.jpg`, '3.jpg', '4.jpg', 'Trips/5.jpg']
    await grimer.open(photos, { withSubfolders: true })
    await judge(grimer, photos.toReversed(), photos)
    await expect(grimer.reviewTitle).toBeVisible()
    await expect(grimer.reviewItems.getByText('Loading...')).toHaveCount(0)
    const boxes = await grimer.reviewItems.evaluateAll((tiles) => tiles.map((tile) => {
      const { top, bottom } = tile.getBoundingClientRect()
      const photo = tile.querySelector('.media-card').getBoundingClientRect()
      const folder = tile.querySelector('.folder-path')?.getBoundingClientRect()
      return { text: tile.innerText.trim(), top, bottom, photo, folder }
    }))
    for (const [i, { text, top, bottom, photo, folder }] of boxes.entries()) {
      expect(photo.width).toBeCloseTo(165, 0)
      expect(photo.height).toBeCloseTo(165, 0)
      expect(photo.top).toBeCloseTo(top, 0)
      if (i % 2 === 1) expect(top).toBeCloseTo(boxes[i - 1].top, 0)
      if (i >= 2) expect(top).toBeCloseTo(boxes[i - 2].bottom + 10, 0)
      if (!folder) expect(text).toBe('Restore')
      else {
        expect(folder.top).toBeGreaterThanOrEqual(photo.bottom)
        expect(folder.bottom).toBeLessThanOrEqual(bottom)
      }
    }
    expect(boxes.filter(({ folder }) => folder)).toHaveLength(2)
  })
})

test('the messages when there are photos only in the subfolders, and they are not included', async ({ grimer, page }) => {
  const HINT = 'To look in its subfolders too, turn on "Include subfolders"'
  await page.goto('')
  await grimer.addPhotos(['.thumbnails/0.jpg'])
  await grimer.openFolderButton.tap()
  await expect.poll(() => grimer.dialogs).toEqual(['No scanable media found in this folder!'])
  await grimer.addPhotos(['Trips/1.jpg'])
  await grimer.openFolderButton.tap()
  await expect.poll(() => grimer.dialogs.at(-1)).toBe(`There is nothing Grimer can show in this folder. ${HINT}.`)
  await grimer.addFile('1.heic', 'x')
  await grimer.openFolderButton.tap()
  await expect.poll(() => grimer.dialogs.at(-1)).toBe(`There is nothing Grimer can show in this folder. Skipped 1 file: 1 HEIC. ${HINT}.`)

  await grimer.includeSubfolders.check()
  await grimer.openFolderButton.tap()
  await judge(grimer, ['Trips/1.jpg'], ['Trips/1.jpg'])
  await grimer.moveToTrashButton.tap()
  await expect(grimer.trashButton).toBeVisible()
  await grimer.addPhotos(['Trips/2.jpg'])
  await grimer.removePhoto('1.heic')
  await grimer.includeSubfolders.uncheck()
  await grimer.openFolderButton.tap() // now it opens, because of the trash
  await expect(grimer.skipped).toHaveText(HINT)
  await expect(grimer.trashButton).toHaveText('Trash (1)')
})

test.describe('a subfolder that cannot be read', () => {
  const makeUnreadable = async (page, name) => {
    const repair = await page.evaluateHandle((name) => {
      const { values } = FileSystemDirectoryHandle.prototype
      FileSystemDirectoryHandle.prototype.values = function () {
        if (this.name === name) throw new DOMException('', 'NotReadableError')
        return values.call(this)
      }
      return () => { FileSystemDirectoryHandle.prototype.values = values }
    }, name)
    return () => repair.evaluate((repair) => repair())
  }

  test('is skipped with a message, and the others are shown', async ({ grimer, page }) => {
    await page.goto('')
    await grimer.addPhotos(['1.jpg', 'Trips/2.jpg', 'Trips/Rome/3.jpg', 'Work/4.jpg'])
    await grimer.addFile('Trips/5.heic', 'x')
    await makeUnreadable(page, 'Rome')
    await grimer.includeSubfolders.check()
    await grimer.openFolderButton.tap()
    await expect(grimer.skipped).toHaveText('Skipped 1 folder that cannot be read: Trips/Rome. Skipped 1 file: 1 HEIC')
    await judge(grimer, ['Work/4.jpg', 'Trips/2.jpg', '1.jpg'], [])
    await expect(grimer.skipped).toHaveText('Skipped 1 folder that cannot be read: Trips/Rome. Skipped 1 file: 1 HEIC')
  })

  test('its photos are not taken for already gone when the move fails', async ({ grimer, page }) => {
    await grimer.open(['1.jpg', 'Trips/2.jpg', 'Trips/3.jpg'], { withSubfolders: true })
    const all = await grimer.treeOnDisk()
    await judge(grimer, ['Trips/3.jpg', 'Trips/2.jpg', '1.jpg'], ['Trips/3.jpg', '1.jpg'])
    const repair = [await makeUnreadable(page, 'Trips')]
    repair.push(await page.evaluateHandle(() => {
      const { getFile } = FileSystemFileHandle.prototype
      FileSystemFileHandle.prototype.getFile = async function () {
        if (this.name === '3.jpg') throw new DOMException('', 'NotFoundError')
        return getFile.call(this)
      }
      return () => { FileSystemFileHandle.prototype.getFile = getFile }
    }).then((handle) => () => handle.evaluate((repair) => repair())))
    await grimer.moveToTrashButton.tap()
    await expect.poll(() => grimer.dialogs).toEqual(['Moved 1 files to trash. Failed: 1'])
    for (const repairIt of repair) await repairIt()
    await expect(grimer.reviewItems).toHaveCount(1)
    await expectFiles(grimer, afterMoving(all, ['1.jpg']))
    await grimer.moveToTrashButton.tap()
    await expect(grimer.trashButton).toHaveText('Trash (2)')
    await expectFiles(grimer, afterMoving(all, ['1.jpg', 'Trips/3.jpg']))
  })

  test('in the trash: the folder is not opened, and the message says which one it is', async ({ grimer, page }) => {
    await grimer.open(['1.jpg', 'Trips/Rome/2.jpg'], { withSubfolders: true })
    await judge(grimer, ['Trips/Rome/2.jpg', '1.jpg'], ['Trips/Rome/2.jpg'])
    await grimer.moveToTrashButton.tap()
    await expect(grimer.trashButton).toBeVisible()
    const all = await grimer.treeOnDisk()
    for (const withSubfolders of [true, false]) { // the trash is always read to the end
      await page.goto('')
      await grimer.includeSubfolders.setChecked(withSubfolders)
      const repair = await makeUnreadable(page, 'Rome')
      grimer.dialogs.length = 0
      await grimer.openFolderButton.tap()
      await expect.poll(() => grimer.dialogs).toEqual([`Failed to access folder, because part of its trash cannot be read: ${inTrash('Trips/Rome')}`])
      await expect(grimer.openFolderButton).toBeVisible()
      expect(await grimer.treeOnDisk()).toEqual(all)
      await repair()
      await grimer.openFolderButton.tap()
      await expect(grimer.trashButton).toHaveText('Trash (1)')
    }
  })

  test('in the trash: nothing is deleted, not even from the others', async ({ grimer, page }) => {
    await grimer.open(['1.jpg', 'Trips/2.jpg'], { withSubfolders: true })
    const all = await grimer.treeOnDisk()
    const marked = ['1.jpg', 'Trips/2.jpg']
    await judge(grimer, marked.toReversed(), marked)
    await moveToTrash(grimer)
    const repair = await makeUnreadable(page, 'Trips')
    await grimer.emptyTrashButton.tap()
    await expect.poll(() => grimer.dialogs.at(-1)).toBe('The trash cannot be read, so nothing was deleted. Check it and try again.')
    await repair()
    await expect(grimer.trashItems).toHaveCount(2)
    await expectFiles(grimer, afterMoving(all, marked))
  })
})

test.describe('in the trash', () => {
  test('all the photos are shown, with or without "Include subfolders"', async ({ grimer }) => {
    await grimer.open(['1.jpg', 'Trips/2.jpg', 'Trips/Rome/3.jpg'], { withSubfolders: true })
    const all = await grimer.treeOnDisk()
    const marked = ['Trips/2.jpg', 'Trips/Rome/3.jpg']
    await judge(grimer, [...marked.toReversed(), '1.jpg'], marked)
    await grimer.moveToTrashButton.tap()
    await expect(grimer.trashButton).toHaveText('Trash (2)')

    await grimer.includeSubfolders.uncheck()
    await grimer.openFolderButton.tap()
    await expect(grimer.counter).toHaveText('1 / 1')
    await grimer.trashButton.tap()
    expect((await grimer.trashNames()).sort()).toEqual(marked)
    await expect(grimer.gridPaths).toHaveCount(2)
    await grimer.restoreAllButton.tap()
    await expect(grimer.trashItems).toHaveCount(0)
    await expectFiles(grimer, all)
  })

  test('a folder deleted in the meantime is created again, and in the others no file is overwritten', async ({ grimer }) => {
    const paths = ['photo.jpg', 'Trips/photo.jpg', 'Trips/Rome/photo.jpg', 'Home/photo.jpg']
    await grimer.open(paths, { withSubfolders: true })
    const all = await grimer.treeOnDisk()
    await judge(grimer, paths.toReversed(), paths)
    await moveToTrash(grimer)
    await grimer.removePhoto('Trips')
    await grimer.addPhotos(['photo.jpg', 'Home/photo.jpg'], { hue: 200 })
    const added = pick(await grimer.treeOnDisk(), ['photo.jpg', 'Home/photo.jpg'])

    await grimer.restoreAllButton.tap()
    await expect(grimer.trashItems).toHaveCount(0)
    await expectFiles(grimer, {
      ...added,
      'photo (1).jpg': all['photo.jpg'],
      'Home/photo (1).jpg': all['Home/photo.jpg'],
      'Trips/photo.jpg': all['Trips/photo.jpg'],
      'Trips/Rome/photo.jpg': all['Trips/Rome/photo.jpg']
    })
    expect(grimer.dialogs).toEqual(['Moved 4 files to trash.'])
  })

  test('a photo that is no longer in the trash does not bring back its folder', async ({ grimer }) => {
    await grimer.open(['1.jpg', 'Trips/2.jpg'], { withSubfolders: true })
    await judge(grimer, ['Trips/2.jpg', '1.jpg'], ['Trips/2.jpg'])
    await moveToTrash(grimer)
    await grimer.removePhoto('Trips')
    await grimer.removePhoto(inTrash('Trips/2.jpg'))
    await grimer.restoreAllButton.tap()
    await expect.poll(() => grimer.dialogs.at(-1)).toBe('Restored 0 files. 1 was already gone.')
    expect(await foldersOnDisk(grimer)).toEqual([])
  })

  test('the empty subfolders are removed, but only the ones of the trash and only if there is really nothing inside', async ({ grimer }) => {
    const paths = ['A/1.jpg', 'A/B/2.jpg', 'A/B/3.jpg', 'C/4.jpg', 'D/E/5.jpg']
    await grimer.open(paths, { withSubfolders: true })
    const userFolders = ['A/', 'A/B/', 'C/', 'D/', 'D/E/']
    await judge(grimer, paths.toReversed(), paths)
    await moveToTrash(grimer)
    await grimer.addFile(inTrash('C/notes.txt'), 'not a photo')
    await grimer.addFile(inTrash('D/.hidden/photo.jpg'), 'not shown')
    const ofTrash = (...folders) => folders.map(inTrash)

    await grimer.restoreButton('A/B/2.jpg').tap()
    await expect(grimer.trashItems).toHaveCount(4)
    expect(await foldersOnDisk(grimer, { ofTrash: true })).toEqual(ofTrash('A/', 'A/B/', 'C/', 'D/', 'D/.hidden/', 'D/E/'))
    await grimer.restoreButton('A/B/3.jpg').tap()
    await expect(grimer.trashItems).toHaveCount(3)
    await expect(grimer.emptyTrashButton).toBeEnabled()
    expect(await foldersOnDisk(grimer, { ofTrash: true })).toEqual(ofTrash('A/', 'C/', 'D/', 'D/.hidden/', 'D/E/'))

    await grimer.emptyTrashButton.tap()
    await expect(grimer.trashItems).toHaveCount(0)
    await expect.poll(() => foldersOnDisk(grimer, { ofTrash: true })).toEqual(ofTrash('C/', 'D/', 'D/.hidden/'))
    const tree = await grimer.treeOnDisk()
    expect(Object.keys(tree)).toEqual(expect.arrayContaining([inTrash('C/notes.txt'), inTrash('D/.hidden/photo.jpg'), inTrash('.nomedia')]))
    expect(await foldersOnDisk(grimer)).toEqual(userFolders) // also the ones that are empty now
  })

  test('a photo added to a subfolder, or replaced, while the confirmation is open: nothing is deleted', async ({ grimer, context }) => {
    await grimer.open(SAME_NAME, { withSubfolders: true })
    const all = await grimer.treeOnDisk()
    const marked = ['a.jpg', 'Trips/a.jpg']
    await judge(grimer, NEWEST_FIRST, marked)
    await moveToTrash(grimer)
    const otherTab = await context.newPage() // because the dialog blocks this one
    await otherTab.goto('')
    let changed = afterMoving(all, marked)
    for (const path of ['Trips/a.jpg', 'Trips/new.jpg']) {
      grimer.onDialog = async () => {
        grimer.onDialog = async () => {}
        await grimer.addPhotos([path], { inTrash: true, hue: 200, page: otherTab })
      }
      grimer.dialogs.length = 0
      await grimer.emptyTrashButton.tap()
      await expect.poll(() => grimer.dialogs.at(1)).toBe('The trash has changed, so nothing was deleted. Check it and try again.')
      await expect(grimer.emptyTrashButton).toBeEnabled()
      const tree = await grimer.treeOnDisk()
      changed = { ...changed, [inTrash(path)]: tree[inTrash(path)] }
      await expectFiles(grimer, changed)
    }
    expect((await grimer.trashNames()).sort()).toEqual([...marked, 'Trips/new.jpg'].sort())
    await grimer.emptyTrashButton.tap()
    await expect(grimer.trashItems).toHaveCount(0)
    await expectFiles(grimer, without(all, marked))
  })

  test('a photo stays where it is when the trash has a file with the name of its folder', async ({ grimer }) => {
    await grimer.open(['1.jpg', 'album.jpg/2.jpg', 'Trips/3.jpg'], { withSubfolders: true })
    await grimer.page.evaluate((trash) => navigator.storage.getDirectory().then((root) => root.getDirectoryHandle(trash, { create: true })), TRASH_FOLDER)
    await grimer.addPhotos(['album.jpg'], { inTrash: true, hue: 200 })
    const all = await grimer.treeOnDisk()
    await judge(grimer, ['Trips/3.jpg', 'album.jpg/2.jpg', '1.jpg'], ['Trips/3.jpg', 'album.jpg/2.jpg'])
    await grimer.moveToTrashButton.tap()
    await expect(grimer.reviewItems).toHaveCount(1)
    expect(grimer.dialogs).toEqual(['Moved 1 files to trash. Failed: 1'])
    expect(await grimer.reviewNames()).toEqual(['album.jpg/2.jpg'])
    await expectFiles(grimer, afterMoving(all, ['Trips/3.jpg']))
  })
})

test('two folders whose names differ only in the case stay two folders', async ({ grimer }) => {
  const paths = ['Trips/a.jpg', 'trips/a.jpg'] // the disk of the tests tells them apart
  await grimer.open(paths, { withSubfolders: true })
  const all = await grimer.treeOnDisk()
  await judge(grimer, paths.toReversed(), paths)
  await moveToTrash(grimer)
  await expectFiles(grimer, afterMoving(all, paths))
  await grimer.restoreButton('trips/a.jpg').tap()
  await expect(grimer.trashItems).toHaveCount(1)
  await expectFiles(grimer, afterMoving(all, ['Trips/a.jpg']))
})

test('a session saved before the subfolders existed is resumed, and is only about the photos directly in the folder', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', 'Trips/2.jpg', '2.jpg', '3.jpg'])
  const all = await grimer.treeOnDisk()
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const judged = await Promise.all(['3.jpg', '2.jpg'].map(async (name) => {
      const { size, lastModified } = await (await root.getFileHandle(name)).getFile()
      return { name, size, lastModified, isMarked: name === '2.jpg' }
    }))
    const { result: db } = await new Promise((resolve) => { indexedDB.open('grimer').onsuccess = (e) => resolve(e.target) })
    const transaction = db.transaction('session', 'readwrite')
    const store = transaction.objectStore('session')
    store.clear()
    store.put(root, ['folder', 'x'])
    store.put({ version: 1, id: 'x', folderName: 'Camera', sortOrder: 'newest', judged }, 'last')
    await new Promise((resolve) => { transaction.oncomplete = resolve })
  })
  await page.goto('')
  await grimer.includeSubfolders.check()
  await expect(grimer.introText).toHaveText('2 swiped so far, 1 marked for deletion.')
  await grimer.resumeButton.tap()
  await expect(grimer.counter).toHaveText('3 / 3')
  await judge(grimer, ['1.jpg'], [])
  expect(await grimer.reviewNames()).toEqual(['2.jpg'])
  await moveToTrash(grimer)
  await expectFiles(grimer, afterMoving(all, ['2.jpg']))
})

test('a trash without subfolders, as the first versions made it, is shown, restored and emptied', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', 'Trips/1.jpg'])
  const all = await grimer.treeOnDisk()
  await page.evaluate(async (trashFolder) => {
    const root = await navigator.storage.getDirectory()
    const trash = await root.getDirectoryHandle(trashFolder, { create: true })
    await trash.getFileHandle('.nomedia', { create: true })
    for (const name of ['1.jpg', '2.jpg']) await (await root.getFileHandle(name)).move(trash)
  }, TRASH_FOLDER)
  for (const withSubfolders of [false, true]) {
    await page.goto('')
    await grimer.includeSubfolders.setChecked(withSubfolders)
    await grimer.openFolderButton.tap()
    await expect(grimer.counter).toHaveText(withSubfolders ? '1 / 2' : '1 / 1')
    await grimer.trashButton.tap()
    expect((await grimer.trashNames()).sort()).toEqual(['1.jpg', '2.jpg'])
  }
  await grimer.restoreButton('2.jpg').tap()
  await expect(grimer.trashItems).toHaveCount(1)
  await expectFiles(grimer, afterMoving(all, ['1.jpg']))
  await grimer.emptyTrashButton.tap()
  await expect(grimer.trashItems).toHaveCount(0)
  await expectFiles(grimer, without(all, ['1.jpg']))
})
