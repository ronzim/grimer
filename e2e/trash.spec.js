import { expect, pick, test, TRASH_FOLDER } from './support/grimer'

/** Marks the first `count` photos, moves them to the trash and returns their names. */
async function moveToTrash(grimer, count) {
  const names = []
  for (let i = 0; i < count; i++) names.push(await grimer.tapDelete())
  if (await grimer.reviewButton.isVisible()) await grimer.reviewButton.tap()
  await grimer.moveToTrashButton.tap()
  await expect(grimer.trashButton).toBeVisible()
  return names
}

test('the trash survives a reload and its photos are not shown again', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  const all = await grimer.contentOnDisk()
  const [trashed] = await moveToTrash(grimer, 1)
  expect(Object.keys(await grimer.contentOnDisk({ inTrash: true }))).toEqual(['.nomedia', trashed])

  await grimer.reopen()
  await expect(grimer.trashButton).toHaveText('Trash (1)')
  const shown = [await grimer.tapKeep(), await grimer.tapKeep()].sort()
  await expect(grimer.allDone).toBeVisible()
  expect(shown).toEqual(Object.keys(all).filter((name) => name !== trashed))

  await grimer.trashButton.tap()
  expect(await grimer.trashNames()).toEqual([trashed])
  expect(await grimer.trashOnDisk()).toEqual(pick(all, [trashed]))
  expect(await grimer.contentOnDisk()).toEqual(pick(all, shown))
})

test('restore one photo, then all of them: they are back in the folder, intact', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg'])
  const all = await grimer.contentOnDisk()
  const [first, second, third] = await moveToTrash(grimer, 3)
  const next = await grimer.photoName()

  await grimer.trashButton.tap()
  await grimer.restoreButton(second).tap()
  await expect(grimer.trashItems).toHaveCount(2)
  expect(await grimer.trashNames()).toEqual([first, third])
  expect(await grimer.trashOnDisk()).toEqual(pick(all, [first, third]))
  expect(await grimer.contentOnDisk()).toEqual(pick(all, Object.keys(all).filter((name) => ![first, third].includes(name))))

  await grimer.restoreAllButton.tap()
  await expect(grimer.trashItems).toHaveCount(0)
  expect(await grimer.trashOnDisk()).toEqual({})
  expect(await grimer.contentOnDisk()).toEqual(all)

  await grimer.leaveTrashButton.tap()
  await expect(grimer.photo).toHaveAttribute('alt', next)
  await expect(grimer.trashButton).toBeHidden()
  expect(grimer.dialogs).toEqual(['Moved 3 files to trash.'])
})

test('empty the trash: only after a confirmation, and only what is in the trash', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
  const all = await grimer.contentOnDisk()
  const trashed = await moveToTrash(grimer, 2)
  const kept = pick(all, Object.keys(all).filter((name) => !trashed.includes(name)))
  await grimer.trashButton.tap()

  grimer.acceptDialogs = false
  await grimer.emptyTrashButton.tap()
  await expect(grimer.emptyTrashButton).toBeEnabled()
  expect(grimer.dialogs.at(-1)).toMatch(/^Permanently delete 2 items and free up \d+ KB\? This cannot be undone\.$/)
  expect(await grimer.trashNames()).toEqual(trashed)
  expect(await grimer.trashOnDisk()).toEqual(pick(all, trashed))
  expect(await grimer.contentOnDisk()).toEqual(kept)

  grimer.acceptDialogs = true
  await grimer.emptyTrashButton.tap()
  await expect(grimer.trashItems).toHaveCount(0)
  expect(await grimer.trashOnDisk()).toEqual({})
  expect(await grimer.contentOnDisk()).toEqual(kept)
})

test.describe('the trash changes behind the screen: nothing is deleted until the user has seen it', () => {
  const changes = {
    'a photo is replaced by another with the same name and size': (grimer, name, page) => grimer.replaceInTrash(name, { page }),
    'a photo is added': (grimer, name, page) => grimer.addPhotos(['new.jpg'], { inTrash: true, page })
  }

  for (const [what, change] of Object.entries(changes)) {
    for (const when of ['before "Empty trash"', 'while the confirmation is open']) {
      test(`${what} ${when}`, async ({ grimer, context }) => {
        await grimer.open(['1.jpg', '2.jpg'])
        const kept = await grimer.contentOnDisk()
        const trashed = await moveToTrash(grimer, 1)
        delete kept[trashed]
        await grimer.trashButton.tap()
        await grimer.trashNames()

        // Another tab, because the dialog blocks this one
        const otherTab = await context.newPage()
        await otherTab.goto('')
        const changeIt = () => change(grimer, trashed[0], otherTab)
        if (when.startsWith('before')) await changeIt()
        else grimer.onDialog = () => { grimer.onDialog = async () => {}; return changeIt() }

        await grimer.emptyTrashButton.tap()
        await expect.poll(() => grimer.dialogs.at(-1)).toBe('The trash has changed, so nothing was deleted. Check it and try again.')
        const changed = await grimer.trashOnDisk()
        expect(Object.keys(changed)).toEqual(what === 'a photo is added' ? [...trashed, 'new.jpg'] : trashed)
        expect((await grimer.trashNames()).sort()).toEqual(Object.keys(changed))

        await grimer.emptyTrashButton.tap() // now it is on screen
        await expect(grimer.trashItems).toHaveCount(0)
        expect(await grimer.trashOnDisk()).toEqual({})
        expect(await grimer.contentOnDisk()).toEqual(kept)
      })
    }
  }

  test('a photo is replaced while the others are being deleted', async ({ grimer, page }) => {
    await grimer.open(['1.jpg', '2.jpg'])
    const trashed = await moveToTrash(grimer, 2)
    await grimer.trashButton.tap()
    expect(await grimer.trashNames()).toEqual(trashed)
    await page.exposeFunction('replaceLast', () => grimer.replaceInTrash(trashed.at(-1)))
    await page.evaluate(() => {
      const { removeEntry } = FileSystemDirectoryHandle.prototype
      FileSystemDirectoryHandle.prototype.removeEntry = async function (name) {
        FileSystemDirectoryHandle.prototype.removeEntry = removeEntry // only the first time
        await removeEntry.call(this, name)
        await window.replaceLast()
      }
    })

    await grimer.emptyTrashButton.tap()
    await expect.poll(() => grimer.dialogs.at(-1)).toBe('Deleted 1 files. Failed: 1')
    expect(await grimer.trashNames()).toEqual([trashed.at(-1)])
    expect(Object.keys(await grimer.trashOnDisk())).toEqual([trashed.at(-1)])

    await grimer.emptyTrashButton.tap() // now it is on screen
    await expect(grimer.trashItems).toHaveCount(0)
    expect(await grimer.trashOnDisk()).toEqual({})
  })
})

test('photos with the same name are all kept, in the trash and when restored', async ({ grimer }) => {
  const { page } = grimer
  await grimer.open(['1.jpg'])
  const { '1.jpg': first } = await grimer.contentOnDisk()
  await moveToTrash(grimer, 1)

  await grimer.addPhotos(['1.jpg'], { hue: 120 })
  const { '1.jpg': second } = await grimer.contentOnDisk()
  await grimer.reopen()
  await moveToTrash(grimer, 1)
  expect(await grimer.trashOnDisk()).toEqual({ '1.jpg': first, '1 (1).jpg': second })

  await grimer.addPhotos(['1.jpg'], { hue: 240 })
  const { '1.jpg': third } = await grimer.contentOnDisk()
  expect(new Set([first, second, third]).size).toBe(3)
  await page.getByRole('button', { name: 'Trash (2)' }).tap()
  await grimer.restoreAllButton.tap()
  await expect(grimer.trashItems).toHaveCount(0)
  expect(await grimer.trashOnDisk()).toEqual({})
  const restored = await grimer.contentOnDisk()
  expect(restored['1.jpg']).toBe(third)
  expect(Object.keys(restored)).toHaveLength(3)
  expect(Object.values(restored).sort()).toEqual([first, second, third].sort())
})

test('a folder with only the trash: it can be opened, and so can another folder', async ({ grimer }) => {
  await grimer.open(['1.jpg'])
  const all = await grimer.contentOnDisk()
  await moveToTrash(grimer, 1)

  await grimer.reopen()
  await expect(grimer.allDone).toBeVisible()
  await expect(grimer.reviewAtEndButton).toBeHidden()
  await expect(grimer.openFolderButton).toBeVisible()
  await grimer.trashButton.tap()
  await grimer.restoreButton('1.jpg').tap()
  await expect(grimer.trashItems).toHaveCount(0)
  await grimer.leaveTrashButton.tap()
  await grimer.openFolderButton.tap()
  await expect(grimer.photo).toHaveAttribute('alt', '1.jpg')
  expect(await grimer.contentOnDisk()).toEqual(all)
})

test('opening a folder with nothing to show does not lose the trash of the current one', async ({ grimer, page }) => {
  await grimer.open(['1.jpg'])
  const all = await grimer.contentOnDisk()
  await moveToTrash(grimer, 1)

  await page.evaluate(() => {
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('empty', { create: true })
  })
  await grimer.openFolderButton.tap()
  await expect.poll(() => grimer.dialogs.at(-1)).toBe('No scanable media found in this folder!')
  await grimer.trashButton.tap()
  await grimer.restoreButton('1.jpg').tap()
  await expect(grimer.trashItems).toHaveCount(0)
  expect(await grimer.contentOnDisk()).toEqual(all)
})

test('the trash itself cannot be opened as a folder to clean', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', '2.jpg'])
  await moveToTrash(grimer, 1)
  const inTrash = await grimer.contentOnDisk({ inTrash: true })
  await grimer.tapKeep()

  await page.evaluate((trashFolder) => {
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(trashFolder)
  }, TRASH_FOLDER)
  await grimer.openFolderButton.tap()
  await expect.poll(() => grimer.dialogs.at(-1)).toBe('This is the trash of Grimer. Open the folder that contains it.')
  await expect(grimer.allDone).toBeVisible()
  await expect(grimer.trashButton).toHaveText('Trash (1)')
  expect(await grimer.contentOnDisk({ inTrash: true })).toEqual(inTrash)
})

test('a file moved with an error is shown where it really is', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  const all = await grimer.contentOnDisk()
  // The first move() works, but then the browser refuses to check it
  const failOnce = () => page.evaluate(() => {
    const { move } = FileSystemFileHandle.prototype
    const { getFileHandle } = FileSystemDirectoryHandle.prototype
    FileSystemFileHandle.prototype.move = async function (...args) {
      await move.apply(this, args)
      FileSystemFileHandle.prototype.move = move
      FileSystemDirectoryHandle.prototype.getFileHandle = async function () {
        FileSystemDirectoryHandle.prototype.getFileHandle = getFileHandle
        throw new DOMException('', 'NotAllowedError')
      }
    }
  })
  const trashed = [await grimer.tapDelete(), await grimer.tapDelete()]
  const next = await grimer.photoName()
  await grimer.reviewButton.tap()
  await failOnce()
  await grimer.moveToTrashButton.tap()
  await expect(grimer.trashButton).toHaveText('Trash (2)')
  expect(grimer.dialogs).toEqual(['Moved 1 files to trash. Failed: 1'])
  await expect(grimer.photo).toHaveAttribute('alt', next)
  await expect(grimer.reviewButton).toBeHidden()
  expect(await grimer.trashOnDisk()).toEqual(pick(all, trashed))

  await grimer.trashButton.tap()
  await grimer.trashNames()
  await failOnce()
  await grimer.restoreAllButton.tap()
  await expect(grimer.trashItems).toHaveCount(0)
  await expect.poll(() => grimer.dialogs.at(-1)).toBe('Restored 1 files. Failed: 1')
  expect(await grimer.contentOnDisk()).toEqual(all)
})

test('files in use stay in the trash', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg'])
  const all = await grimer.contentOnDisk()
  const [locked, free] = await moveToTrash(grimer, 2)
  const unlock = await grimer.lockFile(locked, { inTrash: true })
  await grimer.trashButton.tap()

  await grimer.restoreAllButton.tap()
  await expect(grimer.trashItems).toHaveCount(1)
  await expect.poll(() => grimer.dialogs.at(-1)).toBe('Restored 1 files. Failed: 1')
  expect(await grimer.contentOnDisk()).toEqual(pick(all, [free]))

  await grimer.emptyTrashButton.tap()
  await expect.poll(() => grimer.dialogs.at(-1)).toBe('Deleted 0 files. Failed: 1')
  expect(await grimer.trashNames()).toEqual([locked])
  expect(await grimer.trashOnDisk()).toEqual(pick(all, [locked]))

  await unlock()
  await grimer.restoreAllButton.tap()
  await expect(grimer.trashItems).toHaveCount(0)
  expect(await grimer.contentOnDisk()).toEqual(all)
})

test('two taps in the same instant move and restore the files only once', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  const all = await grimer.contentOnDisk()
  const doubleClick = async (button) => {
    await expect(button).toBeEnabled()
    await button.evaluate((el) => { el.click(); el.click() }) // before Vue can disable it
  }
  const trashed = [await grimer.tapDelete(), await grimer.tapDelete()]
  await grimer.reviewButton.tap()
  await doubleClick(grimer.moveToTrashButton)
  await expect(grimer.trashButton).toHaveText('Trash (2)')
  expect(await grimer.trashOnDisk()).toEqual(pick(all, trashed))

  await grimer.trashButton.tap()
  await doubleClick(grimer.restoreAllButton)
  await expect(grimer.trashItems).toHaveCount(0)
  expect(await grimer.contentOnDisk()).toEqual(all)
  expect(grimer.dialogs).toEqual(['Moved 2 files to trash.'])
})

test('while the files are moving the buttons are disabled', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  const resume = await page.evaluateHandle(() => {
    const { move } = FileSystemFileHandle.prototype
    let resume
    const paused = new Promise((resolve) => { resume = resolve })
    FileSystemFileHandle.prototype.move = async function (...args) {
      await paused
      return move.apply(this, args)
    }
    return resume
  })
  const marked = [await grimer.tapDelete(), await grimer.tapDelete()]
  await grimer.reviewButton.tap()
  await grimer.moveToTrashButton.tap()

  await expect(page.getByRole('button', { name: 'Moving...' })).toBeDisabled()
  await expect(grimer.backButton).toBeDisabled()
  for (const name of marked) await expect(grimer.restoreButton(name)).toBeDisabled()

  await resume.evaluate((resume) => resume())
  await expect(grimer.trashButton).toHaveText('Trash (2)')
  expect(Object.keys(await grimer.trashOnDisk())).toEqual(marked.sort())
})

test.describe('when move() cannot be used, a verified copy takes its place', () => {
  const breakMove = {
    missing: () => { delete FileSystemFileHandle.prototype.move },
    failing: () => {
      FileSystemFileHandle.prototype.move = () => Promise.reject(new DOMException('', 'InvalidModificationError'))
    }
  }

  for (const [problem, script] of Object.entries(breakMove)) {
    test(`move() ${problem}: move to trash and restore`, async ({ grimer, page }) => {
      await page.addInitScript(script)
      await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
      const all = await grimer.contentOnDisk()
      const trashed = await moveToTrash(grimer, 2)
      expect(await grimer.trashOnDisk()).toEqual(pick(all, trashed))
      expect(await grimer.contentOnDisk()).toEqual(pick(all, Object.keys(all).filter((name) => !trashed.includes(name))))

      await grimer.trashButton.tap()
      await grimer.restoreAllButton.tap()
      await expect(grimer.trashItems).toHaveCount(0)
      expect(await grimer.trashOnDisk()).toEqual({})
      expect(await grimer.contentOnDisk()).toEqual(all)
    })
  }

  // Each one breaks the copies and returns the function that repairs them
  const breakCopy = {
    'does not fit on the disk': (grimer) => grimer.limitFreeSpace(2000),
    'is different from the original': async ({ page }) => {
      const repair = await page.evaluateHandle(() => {
        const { createWritable } = FileSystemFileHandle.prototype
        FileSystemFileHandle.prototype.createWritable = async function () {
          const writable = await createWritable.call(this)
          return new WritableStream({
            write: (chunk) => writable.write(chunk.map((byte, i) => (i === 0 ? byte ^ 1 : byte))), // same size
            close: () => writable.close()
          })
        }
        return () => { FileSystemFileHandle.prototype.createWritable = createWritable }
      })
      return () => repair.evaluate((repair) => repair())
    }
  }

  for (const [problem, breakIt] of Object.entries(breakCopy)) {
    test(`the copy ${problem}: the photo stays in the folder and in the review`, async ({ grimer, page }) => {
      await page.addInitScript(breakMove.missing)
      await grimer.open(['1.jpg', '2.jpg'])
      const all = await grimer.contentOnDisk()
      const marked = await grimer.tapDelete()
      const repair = await breakIt(grimer)

      await grimer.reviewButton.tap()
      await grimer.moveToTrashButton.tap()
      await expect(grimer.moveToTrashButton).toBeEnabled()
      expect(grimer.dialogs).toEqual(['Moved 0 files to trash. Failed: 1'])
      expect(await grimer.reviewNames()).toEqual([marked])
      expect(await grimer.contentOnDisk()).toEqual(all)
      expect(await grimer.trashOnDisk()).toEqual({})

      await repair()
      await grimer.moveToTrashButton.tap()
      await expect(grimer.trashButton).toHaveText('Trash (1)')
      expect(await grimer.contentOnDisk()).toEqual(pick(all, Object.keys(all).filter((name) => name !== marked)))
      expect(await grimer.trashOnDisk()).toEqual(pick(all, [marked]))
    })
  }
})
