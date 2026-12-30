import { expect, pick, test, TRASH_FOLDER } from './support/grimer'

// 400x600 pixels, all of the same dark red
const AVIF = Buffer.from('AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAAD8AAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSECAAAAABRpc3BlAAAAAAAAAZAAAAJYAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAABHbWRhdBIACgo4YnHyu2gIaDSAMi8SUJjBMAANAAAEl8rYOPQUwvdxU3iBL653dS7K/q8hx2bDdY/QMdgkpT82FrYXQA==', 'base64')

const NO_PREVIEW = 'Preview not available'

/** Bytes of a 400x600 picture with something on every line, or of a single color. */
const encodePicture = (page, type, color) => page.evaluate(async ({ type, color }) => {
  const canvas = new OffscreenCanvas(400, 600)
  const context = canvas.getContext('2d')
  context.fillStyle = color ?? 'red'
  context.fillRect(0, 0, 400, 600)
  if (!color) {
    for (let y = 0; y < 600; y += 10) {
      context.fillStyle = `hsl(${y}, 70%, 50%)`
      for (let x = y % 40; x < 400; x += 40) context.fillRect(x, y, 20, 10)
    }
  }
  return [...new Uint8Array(await (await canvas.convertToBlob({ type, quality: 0.9 })).arrayBuffer())]
}, { type, color })

/** Moves the marked files to the trash. Returns what is then in the folder, by name. */
async function moveMarkedToTrash(grimer) {
  await expect(grimer.reviewTitle).toBeVisible()
  await grimer.moveToTrashButton.tap()
  await expect(grimer.reviewTitle).toBeHidden()
  return grimer.contentOnDisk()
}

/** Checks that the card has the name of the file, its size and the message, and nothing else. */
async function expectNoPreview(grimer, name, size) {
  await expect(grimer.media.locator('p')).toHaveText([name, size, NO_PREVIEW])
  await expect(grimer.media).not.toContainText('Loading')
  await expect(grimer.media.locator('img, video')).toHaveCount(0)
}

/** Makes the pictures that the app decodes in the background wait for the returned function to be called. */
async function holdDecoding(page) {
  const release = await page.evaluateHandle(() => {
    const { promise, resolve } = Promise.withResolvers()
    const { createImageBitmap } = window
    window.createImageBitmap = async (...args) => {
      await promise
      return createImageBitmap(...args)
    }
    return resolve
  })
  return () => release.evaluate((release) => release())
}

for (const name of ['clip.mov', 'CLIP.MOV', 'clip.3gp']) {
  test(`${name} is a video, even if the browser does not know its type`, async ({ grimer, page }) => {
    await grimer.open(['1.jpg', name, '2.jpg'])
    const all = await grimer.contentOnDisk()
    const type = await page.evaluate(async (name) => (await (await (await navigator.storage.getDirectory()).getFileHandle(name)).getFile()).type, name)
    expect(type).toBe('')

    await grimer.tapKeep()
    await expect(grimer.video).toBeVisible()
    await expect(grimer.photo).toHaveCount(0)
    await expect(grimer.deleteButton).toBeEnabled()
    expect(await grimer.video.evaluate((video) => [video.videoWidth, video.videoHeight])).toEqual([400, 600])
    await grimer.deleteButton.tap()
    await grimer.tapKeep()

    await expect(grimer.reviewItems.locator('.video-sign')).toHaveCount(1)
    expect(await grimer.reviewNames()).toEqual([name])
    expect(await moveMarkedToTrash(grimer)).toEqual(pick(all, ['1.jpg', '2.jpg']))
  })
}

test('an AVIF photo is shown', async ({ grimer, page }) => {
  await page.goto('')
  await grimer.addFile('a.avif', AVIF)
  await grimer.reopen()
  await grimer.checkPhoto({ painted: true })
  expect(await grimer.tapDelete()).toBe('a.avif')
  expect(await moveMarkedToTrash(grimer)).toEqual({})
})

test('a file that cannot be opened has its name, its size and a message, and can be deleted', async ({ grimer, page }) => {
  await page.goto('')
  await grimer.addPhotos(['1.jpg'])
  await grimer.addFile('broken.3gp', 'x'.repeat(2_345_678))
  await grimer.addFile('kept.jpg', 'x')
  await grimer.addFile('broken.jpg', 'x'.repeat(12_345))
  await grimer.reopen()
  const all = await grimer.contentOnDisk()

  await expectNoPreview(grimer, 'broken.jpg', '12 KB')
  await expect(grimer.deleteButton).toBeEnabled()
  await grimer.deleteButton.tap()
  await expectNoPreview(grimer, 'kept.jpg', '1 B')
  await grimer.keepButton.tap()
  await expectNoPreview(grimer, 'broken.3gp', '2.3 MB')
  await expect(grimer.deleteButton).toBeEnabled()
  await grimer.swipe(200)
  await grimer.tapKeep()

  await expect(grimer.reviewItems).toHaveCount(2)
  expect(await moveMarkedToTrash(grimer)).toEqual(pick(all, ['1.jpg', 'kept.jpg']))
  expect(await grimer.trashOnDisk()).toEqual(pick(all, ['broken.3gp', 'broken.jpg']))
})

test('a photo that is loaded but has nothing to show has the message; one that is all black, or half missing, does not', async ({ grimer, page }) => {
  await page.goto('')
  const [jpeg, png, webp, blackJpeg, blackWebp] = [
    await encodePicture(page, 'image/jpeg'), await encodePicture(page, 'image/png'), await encodePicture(page, 'image/webp'),
    await encodePicture(page, 'image/jpeg', 'black'), await encodePicture(page, 'image/webp', 'black')
  ]
  // Not only a few bytes, that would be suspicious in any format: they are followed by 10,000 to ignore
  const longAvif = [...AVIF, 0, 0, 10_000 >> 8, 10_000 & 0xff, ...Buffer.from('free'), ...new Uint8Array(9992)]
  const damagedAvif = longAvif.with(AVIF.length - 20, longAvif[AVIF.length - 20] ^ 0xff)
  // According to its first bytes it is 6000x5000: photos this big are shown in another way
  const huge = [...Buffer.from('RIFF\0\0\0\x01WEBP'), ...webp.slice(Buffer.from(webp).indexOf('VP8 '), -2)]
  huge.splice(26, 4, 6000 & 0xff, 6000 >> 8, 5000 & 0xff, 5000 >> 8)
  const files = { // name → content, and the size on the card if there is nothing to show
    'cut.webp': [webp.slice(0, -2), true],
    'huge.webp': [huge, true],
    'cut.avif': [AVIF.subarray(0, -2), true],
    'damaged.avif': [damagedAvif, true],
    'start.jpg': [jpeg.slice(0, 700), true],
    'start.png': [png.slice(0, 100), true],
    'half.jpg': [jpeg.slice(0, jpeg.length / 2), false],
    'half.png': [png.slice(0, png.length / 2), false],
    'whole.webp': [webp, false],
    'whole.avif': [longAvif, false],
    'black.webp': [blackWebp, false],
    'black.jpg': [blackJpeg, false]
  }
  for (const [name, [content]] of Object.entries(files)) await grimer.addFile(name, content)
  await grimer.reopen()
  const all = await grimer.contentOnDisk()

  for (const [name, [content, isBlank]] of Object.entries(files).toReversed()) {
    if (isBlank) {
      const size = content.length < 1000 ? `${content.length} B` : `${Math.round(content.length / 1000)} KB`
      await expectNoPreview(grimer, name, size)
    } else {
      await expect(grimer.photo).toHaveAttribute('alt', name)
      await expect(grimer.deleteButton).toBeEnabled()
      await expect(grimer.photo).toHaveAttribute('alt', name)
    }
    await expect(grimer.deleteButton).toBeEnabled()
    await (isBlank ? grimer.deleteButton : grimer.keepButton).tap()
  }
  await expect(grimer.reviewItems).toHaveCount(6)
  expect(await moveMarkedToTrash(grimer)).toEqual(pick(all, Object.keys(files).filter((name) => !files[name][1])))
})

test('a photo with nothing to show cannot be chosen before the message is on screen', async ({ grimer, page }) => {
  await page.goto('')
  await grimer.addFile('cut.webp', (await encodePicture(page, 'image/webp')).slice(0, -2))
  await grimer.addPhotos(['1.jpg', '2.jpg'])
  const release = await holdDecoding(page)
  await grimer.openFolderButton.tap()
  for (const name of ['2.jpg', '1.jpg']) { // a normal photo does not wait
    await expect(grimer.photo).toHaveAttribute('alt', name)
    await expect(grimer.deleteButton).toBeEnabled()
    await grimer.keepButton.tap()
  }

  await expect(grimer.photo).toHaveAttribute('alt', 'cut.webp')
  await expect.poll(() => grimer.photo.evaluate((img) => img.complete)).toBe(true)
  await page.waitForTimeout(300) // the time to take it for visible by mistake
  await expect(grimer.deleteButton).toBeDisabled()
  await grimer.deleteButton.tap({ force: true })
  await grimer.swipe(200)
  await expect(grimer.photo).toHaveAttribute('alt', 'cut.webp')

  await release()
  await expect(grimer.media).toContainText(NO_PREVIEW)
  await expect(grimer.deleteButton).toBeEnabled()
  await expect(grimer.reviewButton).toBeHidden()
  await grimer.deleteButton.tap()
  await expect(grimer.reviewItems).toHaveCount(1)
  expect(Object.keys(await moveMarkedToTrash(grimer))).toEqual(['1.jpg', '2.jpg'])
})

test('files of other types are counted in a message, and are never shown or touched', async ({ grimer, page }) => {
  await page.goto('')
  await grimer.addPhotos(['1.jpg', '2.jpg', '3.jpg'])
  const skipped = ['IMG_1.HEIC', 'IMG_2.heic', 'IMG_3.Heic', 'raw.dng']
  const ignored = ['notes.txt', '.hidden.heic']
  for (const name of [...skipped, ...ignored]) await grimer.addFile(name, name)
  await grimer.reopen()
  const all = await grimer.contentOnDisk()

  await expect(grimer.skipped).toHaveText('Skipped 4 files: 3 HEIC, 1 DNG')
  await expect(grimer.counter).toHaveText('1 / 3')
  const removed = [await grimer.tapDelete(), await grimer.swipeRight()]
  await expect(grimer.skipped).toHaveText('Skipped 4 files: 3 HEIC, 1 DNG')
  const kept = await grimer.tapKeep()
  expect(await grimer.reviewNames()).toEqual(removed)

  expect(await moveMarkedToTrash(grimer)).toEqual(pick(all, [kept, ...skipped, ...ignored]))
  expect(await grimer.trashOnDisk()).toEqual(pick(all, removed))
  await expect(grimer.allDone).toBeVisible()
  await expect(grimer.skipped).toHaveText('Skipped 4 files: 3 HEIC, 1 DNG')

  // One of them in the trash, put there by the user: it is not of Grimer to delete
  await page.evaluate(async (folder) => {
    const root = await navigator.storage.getDirectory()
    await (await root.getFileHandle('raw.dng')).move(await root.getDirectoryHandle(folder), 'raw.dng')
  }, TRASH_FOLDER)
  await grimer.trashButton.tap()
  expect((await grimer.trashNames()).sort()).toEqual(removed.toSorted())
  await grimer.emptyTrashButton.tap()
  await expect(grimer.trashItems).toHaveCount(0)
  expect(await grimer.trashOnDisk()).toEqual(pick(all, ['raw.dng']))
  expect(await grimer.contentOnDisk()).toEqual(pick(all, [kept, ...skipped.slice(0, 3), ...ignored]))

  // The message is about the folder that is open
  await grimer.leaveTrashButton.tap()
  for (const name of skipped.slice(0, 3)) await page.evaluate(async (name) => (await navigator.storage.getDirectory()).removeEntry(name), name)
  await grimer.openFolderButton.tap()
  await expect(grimer.counter).toHaveText('1 / 1')
  await expect(grimer.skipped).toHaveCount(0)
})

test('a folder where nothing can be shown says why', async ({ grimer, page }) => {
  await page.goto('')
  await grimer.addFile('notes.txt', 'x')
  await grimer.openFolderButton.tap()
  await expect.poll(() => grimer.dialogs).toEqual(['No scanable media found in this folder!'])

  for (const name of ['1.heic', '2.HEIC', '3.heif']) await grimer.addFile(name, name)
  await grimer.openFolderButton.tap()
  await expect.poll(() => grimer.dialogs.slice(1)).toEqual(['There is nothing Grimer can show in this folder. Skipped 3 files: 2 HEIC, 1 HEIF.'])
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await grimer.filesOnDisk()).toEqual(['1.heic', '2.HEIC', '3.heif', 'notes.txt'])

  // With something in the trash the folder opens all the same
  await page.evaluate(async (folder) => (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true }), TRASH_FOLDER)
  await grimer.addPhotos(['old.jpg'], { inTrash: true })
  await grimer.openFolderButton.tap()
  await expect(grimer.allDone).toBeVisible()
  await expect(grimer.trashButton).toHaveText('Trash (1)')
  await expect(grimer.skipped).toHaveText('Skipped 3 files: 2 HEIC, 1 HEIF')
})
