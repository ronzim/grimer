import { expect, pick, test, TRASH_FOLDER } from './support/grimer'

// 400x600 pixels, half blue and half red
const AVIF = Buffer.from('AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAAFYAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSECAAAAABRpc3BlAAAAAAAAAZAAAAJYAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAABebWRhdBIACgo4YnHyu2gIaDSAMkYTYJixOAAFgAIEl78skiLqfQ6p+sQB2ZJvlTGMvAwPHYwF2prCD5aB+yVdEP0U6eqgAIy8qf0aJxVxB/eJi1dQ66gpS18l', 'base64')

// 400x600 pixels, all red, as a JPEG XL. Only the most recent browsers can open it
const JXL = Buffer.from('/wq6EuDxABRIAKTCDgwAAAAAAAAAAAAAIWsVAIAKlVHGDV7O9Xz5ocNi2sZ1hrbatrCSFcBI4Qln6C7GeI3BARRwjLGhQhwBgGA4Ogj8guH7w9PjEOSUQoTtxzSpR187LAUvJBAlKPk4BEiSVuHT6zeM7tQ11RVNqmfo+atC9/P5ojHOeB7keTWlSUHt9PRhFXnID1FzPWL/tQvBKlWt81BoSBII1wAAAAAAjIyosRuDdmlaDE7FIEQIMQg7IdFTAA0gkUYEmp4PIDhINBQQqDZnGwxNxBFlVV1Vc15W1VXlf3pVnWdjVVfVySNVdVXFS/1Nl/76sFwwrvgBoSQB', 'base64')

/** A part of an AVIF or JXL file. */
function box(type, content) {
  const header = Buffer.alloc(8)
  header.writeUInt32BE(header.length + content.length)
  header.write(type, 4)
  return Buffer.concat([header, content])
}

// To be ignored. Without it the samples would be suspicious because they have too few bytes, whatever their format
const PADDING = box('free', Buffer.from(Array.from({ length: 80_000 }, (_, i) => i % 256)))

/** AVIF with PADDING before the picture. */
const LONG_AVIF = (() => {
  const dataAt = AVIF.indexOf('mdat') - 4
  const start = Buffer.from(AVIF.subarray(0, dataAt))
  const whereIsPicture = Buffer.from([0, 0, 0, dataAt + 8])
  start.writeUInt32BE(dataAt + 8 + PADDING.length, start.indexOf(whereIsPicture))
  return Buffer.concat([start, PADDING, AVIF.subarray(dataAt)])
})()

const LONG_JXL = Buffer.concat([
  box('JXL ', Buffer.from([0x0d, 0x0a, 0x87, 0x0a])), box('ftyp', Buffer.from('jxl \0\0\0\0jxl ')), PADDING, box('jxlc', JXL)
])

const NO_PREVIEW = 'Preview not available'

/** Bytes of a 400x600 picture, of a single color or with so many details that it is not suspicious because of its size. */
const encodePicture = async (page, type, color) => Buffer.from(await page.evaluate(async ({ type, color }) => {
  const canvas = new OffscreenCanvas(400, 600)
  const context = canvas.getContext('2d')
  context.fillStyle = color ?? 'red'
  context.fillRect(0, 0, 400, 600)
  if (!color) {
    for (let i = 0, random = 1; i < 200 * 300; i++) {
      random = random * 48271 % 0x7fffffff // always the same picture
      context.fillStyle = `hsl(${random % 360}, 70%, 50%)`
      context.fillRect(i % 200 * 2, Math.floor(i / 200) * 2, 2, 2)
    }
  }
  return new Uint8Array(await (await canvas.convertToBlob({ type, quality: 0.9 })).arrayBuffer()).toBase64()
}, { type, color }), 'base64')

/** Adds 25 KB of EXIF to a JPEG, as a camera with many notes of its own does. */
function addExif(jpeg) {
  const exif = Buffer.from('\xff\xe1\0\0Exif\0\0II*\0\x08\0\0\0\0\0\0\0\0\0' + 'notes'.repeat(5000), 'latin1')
  exif.writeUInt16BE(exif.length - 2, 2)
  return Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)])
}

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

/** Opens a folder with these files, deletes the ones with nothing to show and checks that only they leave the disk. */
async function expectBlank(grimer, blank, visible) {
  const files = { ...blank, ...visible }
  for (const [name, content] of Object.entries(files)) await grimer.addFile(name, content)
  await grimer.reopen()
  const all = await grimer.contentOnDisk()

  for (const name of Object.keys(files).toReversed()) {
    if (name in blank) {
      const { length } = files[name]
      await expectNoPreview(grimer, name, length < 1000 ? `${length} B` : `${Math.round(length / 1000)} KB`)
    } else {
      await expect(grimer.photo).toHaveAttribute('alt', name)
      await expect(grimer.deleteButton).toBeEnabled()
      await expect(grimer.photo).toHaveAttribute('alt', name) // still there
    }
    await expect(grimer.deleteButton).toBeEnabled()
    await (name in blank ? grimer.deleteButton : grimer.keepButton).tap()
  }
  await expect(grimer.reviewItems).toHaveCount(Object.keys(blank).length)
  expect(await moveMarkedToTrash(grimer)).toEqual(pick(all, Object.keys(visible)))
  expect(await grimer.trashOnDisk()).toEqual(pick(all, Object.keys(blank)))
}

test('a photo that is loaded but has nothing to show has the message; one that is half missing does not', async ({ grimer, page }) => {
  await page.goto('')
  const jpeg = await encodePicture(page, 'image/jpeg')
  const png = await encodePicture(page, 'image/png')
  const webp = await encodePicture(page, 'image/webp')
  // According to its first bytes it is 6000x5000: photos this big are shown in another way
  const huge = [...Buffer.from('RIFF\0\0\0\x01WEBP'), ...webp.slice(webp.indexOf('VP8 '), -2)]
  huge.splice(26, 4, 6000 & 0xff, 6000 >> 8, 5000 & 0xff, 5000 >> 8)
  await expectBlank(grimer, {
    'cut.webp': webp.slice(0, -2),
    'huge.webp': huge,
    'cut.avif': LONG_AVIF.subarray(0, -2),
    'cut.jxl': LONG_JXL.subarray(0, -2),
    'start.jpg': jpeg.slice(0, 2000), // the picture has begun, or it would not be loaded
    'start.png': png.slice(0, 100),
    'start-exif.jpg': addExif(jpeg.slice(0, 2000))
  }, {
    'half.jpg': jpeg.slice(0, jpeg.length / 2),
    'half.png': png.slice(0, png.length / 2),
    'whole.webp': webp,
    'whole.avif': LONG_AVIF
  })
})

test('a photo of the right size, but damaged or not written to the end, has the message if it has nothing to show', async ({ grimer, page }) => {
  await page.goto('')
  const jpeg = await encodePicture(page, 'image/jpeg')
  const png = await encodePicture(page, 'image/png')
  const damagedAvif = Buffer.from(LONG_AVIF)
  damagedAvif[damagedAvif.length - 20] ^= 0xff
  await expectBlank(grimer, {
    'damaged.avif': damagedAvif,
    'zeros.png': Buffer.from(png).fill(0, 100),
    'erased.jpg': Buffer.from(jpeg).fill(0xff, 2000)
  }, {
    'half-zeros.png': Buffer.from(png).fill(0, png.length >> 1),
    'whole-exif.jpg': addExif(jpeg)
  })
})

test('what a photo has to show does not depend on its extension', async ({ grimer, page }) => {
  await page.goto('')
  const webp = await encodePicture(page, 'image/webp')
  await expectBlank(grimer, {
    'cut-webp.jpg': webp.slice(0, -2),
    'cut-webp.png': webp.slice(0, -2),
    'cut-avif.jpg': LONG_AVIF.subarray(0, -2),
    'cut-jxl.jpg': LONG_JXL.subarray(0, -2)
  }, {
    'whole-webp.jpg': webp,
    'whole-avif.jpg': LONG_AVIF
  })
})

test('a photo that is all black is not taken for one with nothing to show', async ({ grimer, page }) => {
  await page.goto('')
  const webp = await encodePicture(page, 'image/webp', 'black')
  const bmp = Buffer.alloc(54 + 400 * 600 * 3) // every pixel is made of zeros, like the end of a file not written to the end
  bmp.write('BM')
  for (const [at, value] of [[2, bmp.length], [10, 54], [14, 40], [18, 400], [22, 600], [26, 1 | 24 << 16]]) bmp.writeUInt32LE(value, at)
  await expectBlank(grimer, { 'cut-black.webp': webp.slice(0, -2) }, {
    'black.jpg': await encodePicture(page, 'image/jpeg', 'black'),
    'black.png': await encodePicture(page, 'image/png', 'black'),
    'black.webp': webp,
    'black-webp.jpg': webp,
    'black.bmp': bmp
  })
})

test('a photo with nothing to show cannot be chosen before the message is on screen', async ({ grimer, page }) => {
  await page.goto('')
  await grimer.addFile('cut.webp', (await encodePicture(page, 'image/webp')).slice(0, -2))
  const jpeg = await encodePicture(page, 'image/jpeg')
  for (const name of ['1.jpg', '2.jpg']) await grimer.addFile(name, jpeg)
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
