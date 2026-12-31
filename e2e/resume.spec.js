import { driveApp, expect, pick, test as grimerTest, TRASH_FOLDER, without } from './support/grimer'
import { inProfile } from './support/profile'

const test = grimerTest.extend(inProfile)

const PHOTOS = ['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg']
const NOTHING_SAVED = 'Select a folder to start cleaning.'

const summary = (swiped, marked) => `${swiped} swiped so far, ${marked} marked for deletion.`

/** Checks the photo on screen, the counter and how many photos are marked. */
async function expectAt(grimer, name, counter, markedCount) {
  await expect(grimer.photo).toHaveAttribute('alt', name)
  await expect(grimer.counter).toHaveText(counter)
  if (markedCount > 0) await expect(grimer.reviewButton).toHaveText(`Review ${markedCount} marked`)
  else await expect(grimer.reviewButton).toBeHidden()
}

/** Checks which photos are marked, moves them to the trash and checks what is on the disk. `all` is the initial content. */
async function moveToTrash(grimer, all, marked, { alreadyInTrash = [] } = {}) {
  if (await grimer.reviewButton.isVisible()) await grimer.reviewButton.tap()
  expect(await grimer.reviewNames()).toEqual(marked)
  await grimer.moveToTrashButton.tap()
  await expect(grimer.reviewTitle).toBeHidden()
  const trashed = [...alreadyInTrash, ...marked]
  expect(await grimer.contentOnDisk()).toEqual(without(all, trashed))
  expect(await grimer.trashOnDisk()).toEqual(pick(all, trashed))
}

/** Clicks a button and, before the browser can do anything else, leaves the page. */
const clickAndReload = (grimer, button, { times = 1 } = {}) => Promise.all([
  grimer.page.waitForEvent('load'),
  button.evaluate((el, times) => {
    for (let i = 0; i < times; i++) el.click()
    location.reload()
  }, times)
])

/** After each save the app checks that its folder is still there: from now on the answer never comes. */
const stopFolderCheck = (page) => page.evaluate(() => { IDBObjectStore.prototype.getKey = () => ({}) })

test('reload midway, then "Resume": same photo, same marks, and only those photos go to the trash', async ({ grimer, page }) => {
  await grimer.open(PHOTOS)
  await page.goto('')
  await expect(grimer.introText).toHaveText(summary(0, 0))
  await grimer.resumeButton.tap()

  const all = await grimer.contentOnDisk()
  const [first, second, third, fourth, fifth] = await grimer.folderOrder()
  await grimer.swipeRight()
  await grimer.tapKeep()
  await grimer.tapDelete()

  await page.goto('')
  await expect(grimer.introText).toHaveText(summary(3, 2))
  await grimer.resumeButton.tap()
  await expectAt(grimer, fourth, '4 / 5', 2)
  await grimer.reviewButton.tap()
  expect(await grimer.reviewNames()).toEqual([first, third])
  await grimer.backButton.tap()

  // "Undo" goes back to the photos judged before
  await grimer.undoButton.tap()
  await expectAt(grimer, third, '3 / 5', 1)
  await grimer.undoButton.tap()
  await expectAt(grimer, second, '2 / 5', 1)
  await grimer.tapDelete()
  await grimer.tapKeep()
  await grimer.tapKeep()
  await expectAt(grimer, fifth, '5 / 5', 2)

  await grimer.resume()
  await expectAt(grimer, fifth, '5 / 5', 2)
  await moveToTrash(grimer, all, [first, second])
  await expectAt(grimer, fifth, '3 / 3', 0)
})

test('the browser is closed and opened again: the session is still there', async ({ grimer, openBrowser }) => {
  await grimer.open(PHOTOS)
  const all = await grimer.contentOnDisk()
  const [first, , third, fourth] = await grimer.folderOrder()
  await grimer.tapDelete()
  await grimer.tapKeep()
  await grimer.tapDelete()

  const context = await openBrowser()
  const later = await driveApp(await context.newPage())
  await later.resume()
  await expectAt(later, fourth, '4 / 5', 2)
  await moveToTrash(later, all, [first, third])
})

test('photos gone, replaced or added in the meantime are not marked, and the last two are shown', async ({ grimer, page }) => {
  await grimer.open(PHOTOS)
  const [gone, replaced, marked, kept, next] = await grimer.folderOrder()
  for (let i = 0; i < 3; i++) await grimer.tapDelete()
  await grimer.tapKeep()

  await page.goto('')
  await grimer.removePhoto(gone)
  await grimer.addPhotos([replaced, 'new.jpg'], { hue: 180 })
  const all = await grimer.contentOnDisk()
  await grimer.resumeButton.tap()
  await expectAt(grimer, 'new.jpg', '3 / 5', 1)
  expect([await grimer.tapKeep(), await grimer.tapKeep(), await grimer.tapKeep()]).toEqual(['new.jpg', replaced, next])
  await moveToTrash(grimer, all, [marked])
  expect(await grimer.filesOnDisk()).toEqual(['new.jpg', replaced, kept, next].sort())
})

test('a photo replaced while the folder is open is to be judged again: the choice was about the other one', async ({ grimer }) => {
  await grimer.open(PHOTOS)
  const [replaced, second, next] = await grimer.folderOrder()
  await grimer.tapDelete()
  await grimer.addPhotos([replaced], { hue: 180 })
  const all = await grimer.contentOnDisk()
  await grimer.tapDelete() // everything is saved again

  await grimer.resume()
  await expectAt(grimer, replaced, '2 / 5', 1) // it is now the newest
  await grimer.tapKeep()
  await expectAt(grimer, next, '3 / 5', 1)
  await moveToTrash(grimer, all, [second])
})

test('the photos left keep the order of the session, whatever has been chosen for the next folder', async ({ grimer, page }) => {
  await page.goto('')
  await grimer.addPhotos(PHOTOS)
  await grimer.sortOrder.selectOption('Oldest first')
  await grimer.openFolderButton.tap()
  await grimer.tapKeep()

  await page.goto('')
  await grimer.sortOrder.selectOption('Newest first')
  await grimer.resumeButton.tap()
  await expectAt(grimer, PHOTOS[1], '2 / 5', 0)
  await grimer.tapKeep()
  await expectAt(grimer, PHOTOS[2], '3 / 5', 0)
})

test.describe('the app is closed right after', () => {
  test('a choice', async ({ grimer }) => {
    await grimer.open(PHOTOS)
    const all = await grimer.contentOnDisk()
    const [first, second, third] = await grimer.folderOrder()
    await clickAndReload(grimer, grimer.deleteButton)
    await expect(grimer.introText).toHaveText(summary(1, 1))
    await grimer.resumeButton.tap()
    await expectAt(grimer, second, '2 / 5', 1)
    await expect(grimer.deleteButton).toBeEnabled()
    await clickAndReload(grimer, grimer.keepButton)
    await expect(grimer.introText).toHaveText(summary(2, 1))
    await grimer.resumeButton.tap()
    await expectAt(grimer, third, '3 / 5', 1)
    await moveToTrash(grimer, all, [first])
  })

  test('"Undo"', async ({ grimer }) => {
    await grimer.open(PHOTOS)
    const all = await grimer.contentOnDisk()
    const [first, second] = await grimer.folderOrder()
    await grimer.tapDelete()
    await grimer.tapDelete()
    await grimer.tapKeep()
    await clickAndReload(grimer, grimer.undoButton, { times: 2 })
    await expect(grimer.introText).toHaveText(summary(1, 1))
    await grimer.resumeButton.tap()
    await expectAt(grimer, second, '2 / 5', 1)
    await moveToTrash(grimer, all, [first])
  })

  test('"Restore" in the review', async ({ grimer }) => {
    await grimer.open(PHOTOS)
    const all = await grimer.contentOnDisk()
    const [restored, marked, next] = await grimer.folderOrder()
    await grimer.tapDelete()
    await grimer.tapDelete()
    await grimer.reviewButton.tap()
    await grimer.reviewNames()
    await clickAndReload(grimer, grimer.restoreButton(restored))
    await expect(grimer.introText).toHaveText(summary(2, 1))
    await grimer.resumeButton.tap()
    await expectAt(grimer, next, '3 / 5', 1)
    await moveToTrash(grimer, all, [marked])
  })

  test('the move to the trash, with its message still open', async ({ grimer, context }) => {
    await grimer.open(PHOTOS)
    const all = await grimer.contentOnDisk()
    const [first, second, third, fourth] = await grimer.folderOrder()
    await grimer.tapDelete()
    await grimer.tapKeep()
    await grimer.tapDelete()
    await grimer.reviewButton.tap()
    let textInOtherTab
    grimer.onDialog = async () => {
      const otherTab = await context.newPage()
      await otherTab.goto('')
      textInOtherTab = await otherTab.locator('.intro-screen p').textContent()
      await otherTab.close() // the photos of a tab in the background are never drawn
    }
    await grimer.moveToTrashButton.tap()
    await expect(grimer.reviewTitle).toBeHidden()
    expect(grimer.dialogs).toEqual(['Moved 2 files to trash.'])
    expect(textInOtherTab).toBe(summary(1, 0))

    await grimer.resume()
    await expectAt(grimer, fourth, '2 / 3', 0)
    await expect(grimer.trashButton).toHaveText('Trash (2)')
    await grimer.undoButton.tap()
    await expectAt(grimer, second, '1 / 3', 0)

    // Back in the folder with the same name, size and date, they must not be marked as before
    await grimer.trashButton.tap()
    await grimer.trashNames()
    await grimer.restoreAllButton.tap()
    await expect(grimer.trashItems).toHaveCount(0)
    expect(await grimer.contentOnDisk()).toEqual(all)
    await grimer.resume()
    await expectAt(grimer, first, '1 / 5', 0)
    expect([await grimer.tapKeep(), await grimer.tapKeep()]).toEqual([first, second])
    await expectAt(grimer, third, '3 / 5', 0)
  })
})

test('the folder is saved when it is opened, not at every choice: if the app is closed meanwhile the choice is lost', async ({ grimer, page }) => {
  await page.addInitScript(() => {
    window.folderWrites = 0
    const { put } = IDBObjectStore.prototype
    IDBObjectStore.prototype.put = function (value, key) {
      if (value instanceof FileSystemHandle) window.folderWrites++
      return put.call(this, value, key)
    }
  })
  const folderWrites = () => page.evaluate(() => window.folderWrites)
  const chooseAndUndo = async () => {
    const restored = await grimer.tapDelete()
    await grimer.tapDelete()
    await grimer.undoButton.tap()
    await grimer.reviewButton.tap()
    await grimer.restoreButton(restored).tap()
    await grimer.backButton.tap()
    await grimer.tapKeep()
  }
  await grimer.open(PHOTOS)
  await chooseAndUndo()
  expect(await folderWrites()).toBe(1)
  await grimer.resume()
  await chooseAndUndo()
  expect(await folderWrites()).toBe(0)
  await page.goto('')
  await expect(grimer.introText).toHaveText(summary(4, 0))
})

test('closed halfway through a move to the trash: the photos already moved are in the trash, the others still marked', async ({ grimer }) => {
  await grimer.open(PHOTOS)
  const all = await grimer.contentOnDisk()
  const [moved, waiting, next] = await grimer.folderOrder()
  await grimer.tapDelete()
  await grimer.tapDelete()
  await grimer.reviewButton.tap()
  await grimer.hold('move', waiting)
  await grimer.moveToTrashButton.tap()
  await expect.poll(async () => Object.keys(await grimer.trashOnDisk())).toEqual([moved])

  await grimer.resume()
  await expectAt(grimer, next, '2 / 4', 1)
  await expect(grimer.trashButton).toHaveText('Trash (1)')
  expect(await grimer.contentOnDisk()).toEqual(without(all, [moved]))

  // Restored from the trash it is a photo like the others, even if the first session ended while it was marked
  await grimer.trashButton.tap()
  await grimer.restoreButton(moved).tap()
  await expect(grimer.trashItems).toHaveCount(0)
  await grimer.resume()
  await expectAt(grimer, moved, '2 / 5', 1)
  await grimer.tapKeep()
  await moveToTrash(grimer, all, [waiting])
})

test('all the photos judged and some marked: "Resume" goes to the review', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  const all = await grimer.contentOnDisk()
  const marked = [await grimer.tapDelete()]
  await grimer.tapKeep()
  marked.push(await grimer.tapDelete())
  await expect(grimer.reviewTitle).toBeVisible()

  await grimer.resume()
  await moveToTrash(grimer, all, marked)
  await expect(grimer.allDone).toBeVisible()

  // Nothing is left to judge nor marked
  await page.goto('')
  await expect(grimer.introText).toHaveText(NOTHING_SAVED)
  await expect(grimer.resumeButton).toBeHidden()
})

test('at the end of a folder without marked photos there is nothing to resume, until "Undo"', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', '2.jpg'])
  await grimer.tapKeep()
  const last = await grimer.tapDelete()
  await grimer.restoreButton(last).tap()
  await page.goto('')
  await expect(grimer.introText).toHaveText(NOTHING_SAVED)
  await expect(grimer.resumeButton).toBeHidden()

  await grimer.openFolderButton.tap()
  await grimer.tapKeep()
  await grimer.tapKeep()
  await expect(grimer.allDone).toBeVisible()
  await stopFolderCheck(page) // the folder has to be saved again with "Undo", not when it is found missing
  await grimer.undoButton.tap()
  await grimer.resume()
  await expectAt(grimer, last, '2 / 2', 0)
})

test('"Open Folder" starts from the beginning, and takes the place of the session only when the folder is open', async ({ grimer, page }) => {
  await grimer.open(PHOTOS)
  const [first, second, third] = await grimer.folderOrder()
  await grimer.tapDelete()
  await grimer.tapDelete()

  await page.goto('')
  await page.evaluate(() => {
    const { showDirectoryPicker } = window
    window.showDirectoryPicker = async () => {
      window.showDirectoryPicker = showDirectoryPicker
      throw new DOMException('Cancelled by the user', 'AbortError')
    }
  })
  await grimer.openFolderButton.tap()
  await grimer.resume()
  await expectAt(grimer, third, '3 / 5', 2)

  await page.goto('')
  await grimer.openFolderButton.tap()
  await expectAt(grimer, first, '1 / 5', 0)
  await page.goto('')
  await expect(grimer.introText).toHaveText(summary(0, 0))
  await grimer.resumeButton.tap()
  await grimer.tapKeep()
  await expectAt(grimer, second, '2 / 5', 0)
})

test('permission denied: the session stays, and can be resumed with another tap', async ({ grimer, page }) => {
  await grimer.open(PHOTOS)
  const [first, second] = await grimer.folderOrder()
  await grimer.tapDelete()
  await page.goto('')
  await page.evaluate(() => { // in the private file system of the test the permission is always granted
    window.permissionRequests = []
    window.permission = 'denied'
    FileSystemHandle.prototype.requestPermission = async ({ mode }) => {
      window.permissionRequests.push({ mode, hasTap: navigator.userActivation.isActive })
      return window.permission
    }
  })

  await grimer.resumeButton.tap()
  await expect.poll(() => grimer.dialogs).toEqual(['To resume, Grimer needs the permission to edit the files in this folder.'])
  await expect(grimer.introText).toHaveText(summary(1, 1))
  await expect(grimer.openFolderButton).toBeEnabled()

  await page.evaluate(() => { window.permission = 'granted' })
  await grimer.resumeButton.tap()
  await expectAt(grimer, second, '2 / 5', 1)
  await grimer.undoButton.tap()
  await expectAt(grimer, first, '1 / 5', 0)
  expect(await page.evaluate(() => window.permissionRequests)).toEqual(Array(2).fill({ mode: 'readwrite', hasTap: true }))
})

test('the folder is gone: a clear message, and another one can be opened', async ({ grimer, page }) => {
  await grimer.open(PHOTOS)
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const camera = await root.getDirectoryHandle('Camera', { create: true })
    for (const name of ['1.jpg', '2.jpg', '3.jpg']) await (await root.getFileHandle(name)).move(camera)
    window.showDirectoryPicker = async () => camera
  })
  while (!(await grimer.allDone.isVisible())) await grimer.keepButton.tap()
  await grimer.openFolderButton.tap()
  await expectAt(grimer, '3.jpg', '1 / 3', 0)
  await page.goto('')
  await expect(grimer.resumeButton).toHaveText('Resume Camera')

  await page.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry('Camera', { recursive: true }))
  await grimer.resumeButton.tap()
  await expect.poll(() => grimer.dialogs).toEqual(['This folder is no longer there. You can open another one.'])
  await expect(grimer.resumeButton).toBeVisible()
  await grimer.openFolderButton.tap()
  await expectAt(grimer, '5.jpg', '1 / 2', 0)
})

test('no photos are left in the folder: a message, and nothing more to resume', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', '2.jpg'])
  await grimer.tapDelete()
  await page.goto('')
  for (const name of ['1.jpg', '2.jpg']) await grimer.removePhoto(name)
  await grimer.resumeButton.tap()
  await expect.poll(() => grimer.dialogs).toEqual(['No scanable media found in this folder!'])
  for (let i = 0; i < 2; i++) {
    await expect(grimer.introText).toHaveText(NOTHING_SAVED)
    await expect(grimer.resumeButton).toBeHidden()
    await page.goto('')
  }
})

test('the files that cannot be shown are counted again', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  await grimer.addFile('1.heic', 'x')
  const all = await grimer.contentOnDisk()
  const removed = await grimer.tapDelete()
  await expect(grimer.skipped).toHaveCount(0) // it was not there when the folder was opened

  await grimer.resume()
  await expect(grimer.skipped).toHaveText('Skipped 1 file: 1 HEIC')
  await expect(grimer.counter).toHaveText('2 / 3')
  const kept = [await grimer.tapKeep(), await grimer.tapKeep()]
  await moveToTrash(grimer, all, [removed])
  await expect(grimer.skipped).toHaveText('Skipped 1 file: 1 HEIC')

  // Now without photos
  await grimer.addFile('2.dng', 'x')
  await grimer.reopen()
  await grimer.tapKeep()
  for (const name of kept) await grimer.removePhoto(name)
  await page.evaluate(async (folder) => (await navigator.storage.getDirectory()).removeEntry(folder, { recursive: true }), TRASH_FOLDER)
  await grimer.resume()
  await expect.poll(() => grimer.dialogs.at(-1)).toBe('There is nothing Grimer can show in this folder. Skipped 2 files: 1 DNG, 1 HEIC.')
  await expect(grimer.introText).toHaveText(NOTHING_SAVED)
  expect(await grimer.filesOnDisk()).toEqual(['1.heic', '2.dng'])
})

test('two taps on "Resume" resume once: the second one does not undo the choices made in the meantime', async ({ grimer, page }) => {
  await grimer.open(PHOTOS)
  const third = (await grimer.folderOrder())[2]
  await grimer.tapDelete()
  await page.goto('')
  await page.evaluate(() => {
    const { requestPermission } = FileSystemHandle.prototype
    let delay = 0
    FileSystemHandle.prototype.requestPermission = async function (...args) {
      await new Promise((resolve) => setTimeout(resolve, delay++ * 500))
      return requestPermission.apply(this, args)
    }
  })
  await grimer.resumeButton.evaluate((el) => { el.click(); el.click() })
  await grimer.tapDelete()
  await page.waitForTimeout(700) // the time to go back by mistake
  await expectAt(grimer, third, '3 / 5', 2)
})

test('another tab has gone on with the session: "Resume" starts from there', async ({ grimer, page, context }) => {
  await grimer.open(PHOTOS)
  const [first, second] = await grimer.folderOrder()
  await grimer.tapDelete()
  await grimer.tapDelete()
  const otherTab = await context.newPage()
  await otherTab.goto('')
  await expect(otherTab.locator('.intro-screen p')).toHaveText(summary(2, 2))

  await grimer.undoButton.tap()
  await expectAt(grimer, second, '2 / 5', 1)
  await otherTab.getByRole('button', { name: /^Resume/ }).tap()
  await expect(otherTab.locator('.counter')).toHaveText('2 / 5')
  await expect(otherTab.getByRole('button', { name: 'Review 1 marked' })).toBeVisible()

  // And if it has finished the folder, there is nothing to resume
  const thirdTab = await context.newPage()
  const dialogs = []
  thirdTab.on('dialog', (dialog) => { dialogs.push(dialog.message()); dialog.accept() })
  await thirdTab.goto('')
  await page.bringToFront()
  await grimer.undoButton.tap()
  await expectAt(grimer, first, '1 / 5', 0)
  for (let i = 0; i < 5; i++) await grimer.tapKeep()
  await expect(grimer.allDone).toBeVisible()
  await thirdTab.getByRole('button', { name: /^Resume/ }).tap()
  await expect.poll(() => dialogs).toEqual(['There is nothing to resume any more.'])
  await expect(thirdTab.locator('.intro-screen p')).toHaveText(NOTHING_SAVED)
})

test('two tabs on different folders: the last one that saves can be resumed, and never with the folder of the other', async ({ grimer, page, context }) => {
  await grimer.open([...PHOTOS, 'a.jpg', 'b.jpg'])
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const camera = await root.getDirectoryHandle('Camera', { create: true })
    for (const name of ['a.jpg', 'b.jpg']) await (await root.getFileHandle(name)).move(camera)
  })
  await grimer.reopen()
  const all = await grimer.contentOnDisk()
  const marked = [await grimer.tapDelete()]
  const other = await driveApp(await context.newPage())
  await other.page.addInitScript(() => {
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Camera')
  })
  const openOther = async () => {
    await other.page.bringToFront()
    await other.reopen()
    await expectAt(other, 'b.jpg', '1 / 2', 0)
  }
  const third = await context.newPage()
  const thirdText = third.locator('.intro-screen p')
  const thirdResume = third.getByRole('button', { name: /^Resume/ })

  // The first tab is closed before it knows that its folder is no longer saved: nothing, rather than a mix
  await openOther()
  await page.bringToFront()
  await stopFolderCheck(page)
  marked.push(await grimer.tapDelete())
  await third.goto('')
  await expect(thirdText).toHaveText(NOTHING_SAVED)
  await expect(thirdResume).toBeHidden()

  await page.bringToFront()
  await grimer.reopen()
  for (let i = 0; i < 2; i++) expect(await grimer.tapDelete()).toBe(marked[i])
  await openOther()
  await third.goto('')
  await expect(thirdText).toHaveText(summary(0, 0))
  await expect(thirdResume).toHaveText('Resume Camera')

  // The first tab goes on: its session is back, with its folder
  await page.bringToFront()
  marked.push(await grimer.tapDelete())
  await expect(async () => { // it takes a moment to find out that the folder has to be saved again
    await third.goto('')
    await expect(thirdText).toHaveText(summary(3, 3), { timeout: 500 })
  }).toPass({ timeout: 5000 })
  await grimer.resume()
  await expectAt(grimer, '2.jpg', '4 / 5', 3)
  await moveToTrash(grimer, all, marked)
  expect(await other.page.evaluate(async () => {
    const camera = await (await navigator.storage.getDirectory()).getDirectoryHandle('Camera')
    return (await Array.fromAsync(camera.keys())).sort()
  })).toEqual(['a.jpg', 'b.jpg'])
})

test('reading the session takes too long: the first screen comes all the same, and "Resume" as soon as it can', async ({ grimer, page, context }) => {
  await grimer.open(PHOTOS)
  const second = (await grimer.folderOrder())[1]
  await grimer.tapDelete()
  // Another tab keeps the database busy, so the reads wait
  const otherTab = await context.newPage()
  await otherTab.goto('')
  const keepBusy = () => otherTab.evaluate(() => new Promise((resolve) => {
    indexedDB.open('grimer').onsuccess = (e) => {
      const store = e.target.result.transaction('session', 'readwrite').objectStore('session')
      window.isBusy = true
      const goOn = () => {
        if (window.isBusy) store.count().onsuccess = goOn
        resolve()
      }
      goOn()
    }
  }))
  const letGo = () => otherTab.evaluate(() => { window.isBusy = false })
  await page.bringToFront()

  await keepBusy()
  await page.goto('')
  await expect(grimer.introText).toHaveText(NOTHING_SAVED)
  await expect(grimer.openFolderButton).toBeEnabled()
  await expect(grimer.resumeButton).toBeHidden()
  await letGo()
  await expect(grimer.introText).toHaveText(summary(1, 1))

  // Slow when it is tapped: the session is not lost
  await keepBusy()
  await grimer.resumeButton.tap()
  await expect.poll(() => grimer.dialogs, { timeout: 7000 }).toEqual(['The saved session could not be read. Try again.'])
  await expect(grimer.introText).toHaveText(summary(1, 1))
  await letGo()
  await grimer.resumeButton.tap()
  await expectAt(grimer, second, '2 / 5', 1)
})

test('the disk is full: an old mark does not come back, and saving works again when there is space', async ({ grimer, page, context }) => {
  await grimer.open(PHOTOS)
  const all = await grimer.contentOnDisk()
  const [first, second, third] = await grimer.folderOrder()
  await grimer.tapDelete()
  await grimer.tapDelete()
  // The browser checks the space only now and then: with limitFreeSpace() it would take half a minute to notice
  const freeSpace = await page.evaluateHandle(() => {
    const { put } = IDBObjectStore.prototype
    IDBObjectStore.prototype.put = function (...args) {
      const { transaction } = this
      transaction.commit = transaction.abort
      return put.apply(this, args)
    }
    return () => { IDBObjectStore.prototype.put = put }
  })
  await grimer.undoButton.tap()
  await grimer.undoButton.tap()
  await grimer.tapKeep()
  await expectAt(grimer, second, '2 / 5', 0)
  const otherTab = await context.newPage()
  await otherTab.goto('')
  await expect(otherTab.locator('.intro-screen p')).toHaveText(NOTHING_SAVED)
  await otherTab.close()

  await freeSpace.evaluate((freeSpace) => freeSpace())
  await grimer.tapDelete()
  await grimer.resume()
  await expectAt(grimer, third, '3 / 5', 1)
  await moveToTrash(grimer, all, [second])
  expect(await grimer.filesOnDisk()).toContain(first)
})

test.describe('the browser does not save the session: everything else works as usual', () => {
  const problems = {
    'IndexedDB is missing': () => { delete window.indexedDB; delete Window.prototype.indexedDB },
    'IndexedDB cannot be opened': () => {
      IDBFactory.prototype.open = () => { throw new DOMException('', 'SecurityError') }
    },
    'IndexedDB does not answer': () => { IDBFactory.prototype.open = () => ({}) },
    'its tables are different': () => {
      const { open } = IDBFactory.prototype
      IDBFactory.prototype.open = function (name) {
        const request = open.call(this, name, 7)
        return Object.defineProperty(request, 'onupgradeneeded', { set() {} }) // so the table is never created
      }
    }
  }

  for (const [problem, script] of Object.entries(problems)) {
    test(problem, async ({ grimer, page }) => {
      const errors = []
      page.on('pageerror', (err) => errors.push(err))
      await page.addInitScript(script)
      await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
      const all = await grimer.contentOnDisk()
      const marked = [await grimer.tapDelete()]
      await grimer.tapKeep()
      await grimer.undoButton.tap()
      marked.push(await grimer.tapDelete())
      await grimer.tapKeep()
      await moveToTrash(grimer, all, marked)
      await grimer.undoButton.tap()

      await page.goto('')
      await expect(grimer.openFolderButton).toBeVisible()
      await expect(grimer.introText).toHaveText(NOTHING_SAVED)
      await expect(grimer.resumeButton).toBeHidden()
      expect(errors).toEqual([])
    })
  }
})

test('data of another version, or that makes no sense, is ignored and then replaced', async ({ grimer, page }) => {
  await grimer.open(PHOTOS)
  const errors = []
  page.on('pageerror', (err) => errors.push(err))

  /** Changes what is saved. The change is given as text because it runs in the page. */
  const changeSaved = (change, { ofFolder = false } = {}) => page.evaluate(({ change, ofFolder }) => new Promise((resolve, reject) => {
    const request = indexedDB.open('grimer')
    request.onsuccess = () => {
      const transaction = request.result.transaction('session', 'readwrite')
      const store = transaction.objectStore('session')
      const keys = store.getAllKeys()
      keys.onsuccess = () => {
        const key = keys.result.find((key) => Array.isArray(key) === ofFolder)
        const saved = store.get(key)
        saved.onsuccess = () => store.put(new Function('saved', `return ${change}`)(saved.result), key)
      }
      transaction.oncomplete = resolve
      transaction.onabort = () => reject(transaction.error)
    }
  }), { change, ofFolder })

  const changes = [
    '({ ...saved, version: 3 })',
    '({ ...saved, version: 1 })', // without the names that it had
    '({ ...saved, version: 1, judged: [null] })',
    '({ ...saved, version: 1, judged: 1 })',
    '({ ...saved, judged: [null] })',
    '({ ...saved, judged: [{ ...saved.judged[0], isMarked: "maybe" }] })',
    '({ ...saved, judged: [{ ...saved.judged[0], path: 1 }] })',
    '({ ...saved, judged: 1 })',
    '({ ...saved, id: "another" })',
    '({ ...saved, id: null })',
    '({ version: 1 })',
    '"text"'
  ]
  for (const change of changes) {
    await grimer.reopen()
    await grimer.tapDelete()
    await page.goto('')
    await expect(grimer.introText).toHaveText(summary(1, 1))
    await changeSaved(change)
    await page.goto('')
    await expect(grimer.introText, change).toHaveText(NOTHING_SAVED)
    await expect(grimer.resumeButton).toBeHidden()
  }
  await grimer.reopen()
  await grimer.tapKeep()
  await page.goto('')
  await expect(grimer.introText).toHaveText(summary(1, 0))

  await changeSaved('"text"', { ofFolder: true })
  await grimer.resumeButton.tap()
  await expect.poll(() => grimer.dialogs).toEqual(['There is nothing to resume any more.'])
  await expect(grimer.introText).toHaveText(NOTHING_SAVED)
  expect(errors).toEqual([])
})
