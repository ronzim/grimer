import { devices } from '@playwright/test'
import { driveApp, expect, pick, test } from './support/grimer'

const PHOTOS = ['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg']
const NOTHING_SAVED = 'Select a folder to start cleaning.'

const summary = (swiped, marked) => `${swiped} swiped so far, ${marked} marked for deletion.`
const without = (all, names) => pick(all, Object.keys(all).filter((name) => !names.includes(name)))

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

test('the browser is closed and opened again: the session is still there', async ({ playwright, baseURL }, testInfo) => {
  // Not a private window, as in the other tests: it would lose everything
  const openBrowser = async () => {
    const context = await playwright.chromium.launchPersistentContext(testInfo.outputPath('profile'), {
      ...devices['Pixel 7'], channel: 'chromium', baseURL, serviceWorkers: 'block'
    })
    return { context, grimer: await driveApp(context.pages()[0]) }
  }

  const before = await openBrowser()
  await before.grimer.open(PHOTOS)
  const all = await before.grimer.contentOnDisk()
  const [first, , third, fourth] = await before.grimer.folderOrder()
  await before.grimer.tapDelete()
  await before.grimer.tapKeep()
  await before.grimer.tapDelete()
  await before.context.close()

  const { context, grimer } = await openBrowser()
  await grimer.resume()
  await expectAt(grimer, fourth, '4 / 5', 2)
  await moveToTrash(grimer, all, [first, third])
  await context.close()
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

  /** Changes what is saved. It is given as text because it runs in the page. */
  const changeSaved = (change) => page.evaluate((change) => new Promise((resolve, reject) => {
    const request = indexedDB.open('grimer')
    request.onsuccess = () => {
      const transaction = request.result.transaction('session', 'readwrite')
      const store = transaction.objectStore('session')
      const saved = store.get('last')
      saved.onsuccess = () => store.put(new Function('saved', `return ${change}`)(saved.result), 'last')
      transaction.oncomplete = resolve
      transaction.onabort = () => reject(transaction.error)
    }
  }), change)

  const changes = [
    '({ ...saved, version: 2 })',
    '({ ...saved, judged: [null] })',
    '({ ...saved, judged: [{ ...saved.judged[0], isMarked: "maybe" }] })',
    '({ ...saved, judged: 1 })',
    '({ ...saved, folder: "Camera" })',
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
  await grimer.openFolderButton.tap()
  await grimer.tapKeep()
  await page.goto('')
  await expect(grimer.introText).toHaveText(summary(1, 0))
  expect(errors).toEqual([])
})
