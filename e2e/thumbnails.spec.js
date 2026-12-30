import { expect, pick, test, TRASH_FOLDER } from './support/grimer'

let errors
test.beforeEach(async ({ page }) => {
  errors = []
  page.on('pageerror', (err) => errors.push(err.message)) // unhandled rejections too
  page.on('console', (message) => {
    const isExpected = /^(Error making the thumbnail|Failed to process): /.test(message.text()) // the app tells the user
    if (message.type() === 'error' && !isExpected) errors.push(message.text())
  })
  await recordWork(page)
})
test.afterEach(() => expect(errors).toEqual([]))

/** Records in `window.work` the photos the app decodes and what it keeps in memory. `work.hold()` stops the decodings until `work.release()`. */
async function recordWork(page) {
  await page.addInitScript(() => {
    /** Name of the color of a pixel: for the tests that look at what is drawn. */
    window.colorAt = (context, x, y) => {
      const bits = [...context.getImageData(Math.floor(x), Math.floor(y), 1, 1).data].slice(0, 3).map((value) => Number(value > 128)).join('')
      return { '000': 'black', 100: 'red', '010': 'lime', '001': 'blue', 110: 'yellow', '011': 'cyan', 101: 'magenta', 111: 'white' }[bits]
    }

    const work = { decoded: [], decodings: 0, maxDecodings: 0, bitmaps: new Set(), urls: new Set(), players: [], maxPlayers: 0 }
    window.work = work
    let gate
    work.hold = () => { gate = Promise.withResolvers() }
    work.release = () => gate.resolve()

    const wrap = (object, method, wrapper) => {
      const original = object[method]
      object[method] = function (...args) { return wrapper.call(this, () => original.apply(this, args), ...args) }
    }
    wrap(window, 'createImageBitmap', async (create, source) => {
      if (source instanceof File) work.decoded.push(source.name)
      work.maxDecodings = Math.max(work.maxDecodings, ++work.decodings)
      try {
        await gate?.promise
        const bitmap = await create()
        work.bitmaps.add(bitmap)
        return bitmap
      } finally {
        work.decodings--
      }
    })
    wrap(OffscreenCanvas.prototype, 'transferToImageBitmap', (transfer) => {
      const bitmap = transfer()
      work.bitmaps.add(bitmap)
      return bitmap
    })
    wrap(ImageBitmap.prototype, 'close', function (close) {
      work.bitmaps.delete(this)
      close()
    })
    wrap(URL, 'createObjectURL', (create) => {
      const url = create()
      work.urls.add(url)
      return url
    })
    wrap(URL, 'revokeObjectURL', (revoke, url) => {
      work.urls.delete(url)
      revoke()
    })
    wrap(document, 'createElement', (create, name) => {
      const element = create()
      if (name === 'video') {
        work.players.push(element)
        work.maxPlayers = Math.max(work.maxPlayers, 1 + work.players.filter((player) => player.hasAttribute('src')).length)
      }
      return element
    })
  })
}

/** Waits until the work is over, and checks that all it needed is released. The thumbnails are not here: they are in their canvas. */
const expectAllReleased = (page) => expect.poll(() => page.evaluate(() => {
  const { decodings, bitmaps, urls, players } = window.work
  return { decodings, bitmaps: bitmaps.size, urls: urls.size, players: players.filter((player) => player.hasAttribute('src')).length }
})).toEqual({ decodings: 0, bitmaps: 0, urls: 0, players: 0 })

const decoded = (page) => page.evaluate(() => window.work.decoded)

/** Opens the trash of a folder that has nothing else. `fill` puts the files there. */
async function openTrashWith(grimer, fill) {
  const { page } = grimer
  await page.goto('')
  await page.evaluate(async (name) => {
    await (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true })
  }, TRASH_FOLDER)
  await fill()
  await grimer.openFolderButton.tap()
  await grimer.trashButton.tap()
  await expect(grimer.trashTitle).toBeVisible()
}

const card = (grimer, name) => grimer.trashItems.filter({ has: grimer.page.getByRole('img', { name, exact: true }) })

/** Colors at these points of a card, in fractions of its size, taken from a screenshot: what the user sees. */
async function colorsOf(grimer, name, points) {
  const screenshot = (await card(grimer, name).screenshot()).toString('base64')
  return grimer.page.evaluate(async ({ screenshot, points }) => {
    const image = new Image()
    image.src = `data:image/png;base64,${screenshot}`
    await image.decode()
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')
    context.drawImage(image, 0, 0)
    return points.map(([x, y]) => window.colorAt(context, x * image.width, y * image.height))
  }, { screenshot, points })
}

const COLORS = ['red', 'lime', 'blue', 'yellow', 'cyan', 'magenta']

/** Fills the trash with photos of 12 megapixels, named 0.jpg, 1.jpg... Each one has the next of COLORS. */
async function addBigPhotos(page, count) {
  await page.evaluate(async ({ count, COLORS, trashFolder }) => {
    const pictures = await Promise.all(COLORS.map((color) => { // the slow part, so the photos are copies of these
      const canvas = new OffscreenCanvas(4000, 3000)
      const context = canvas.getContext('2d')
      context.fillStyle = color
      context.fillRect(0, 0, 4000, 3000)
      return canvas.convertToBlob({ type: 'image/jpeg' })
    }))
    const trash = await (await navigator.storage.getDirectory()).getDirectoryHandle(trashFolder)
    await Promise.all(Array.from({ length: count }, async (_, i) => {
      const writable = await (await trash.getFileHandle(`${i}.jpg`, { create: true })).createWritable()
      await writable.write(pictures[i % COLORS.length])
      await writable.close()
    }))
  }, { count, COLORS, trashFolder: TRASH_FOLDER })
}

/** Every card of the grid: how many screens it is away from what is visible, and the color of its thumbnail, or null. */
const readCards = (page) => page.locator('.grid').evaluate((grid) => {
  const visible = grid.getBoundingClientRect()
  return [...grid.children].map((item) => {
    const { top, bottom } = item.getBoundingClientRect()
    const canvas = item.querySelector('canvas')
    return {
      name: canvas.ariaLabel,
      distance: Math.max(0, visible.top - bottom, top - visible.bottom) / visible.height,
      color: canvas.width ? window.colorAt(canvas.getContext('2d'), canvas.width / 2, canvas.height / 2) : null
    }
  })
})

/** Waits until the cards within a screen have their own thumbnail and those beyond two have none. Returns the names of the first ones. */
async function expectOnlyNearDrawn(page) {
  const colorOf = (name) => COLORS[parseInt(name) % COLORS.length]
  let near
  await expect(async () => {
    const cards = await readCards(page)
    near = cards.filter(({ distance }) => distance < 1)
    const far = cards.filter(({ distance }) => distance > 2)
    expect(near.map(({ color }) => color)).toEqual(near.map(({ name }) => colorOf(name)))
    expect(far.filter(({ color }) => color)).toEqual([])
  }).toPass({ timeout: 10_000 })
  return near.map(({ name }) => name)
}

test('with 300 photos of 12 megapixels only the thumbnails near the screen are in memory', async ({ grimer, page }) => {
  test.slow()
  await openTrashWith(grimer, () => addBigPhotos(page, 300))
  const names = await grimer.trashNames()
  expect(names).toHaveLength(300)
  const near = await expectOnlyNearDrawn(page)
  expect(near.length).toBeLessThan(20)
  expect((await decoded(page)).sort()).toEqual(near.toSorted()) // each one once

  // A little down and back: the first ones are not made again
  const scrollTo = (screens) => page.locator('.grid').evaluate((grid, screens) => { grid.scrollTop = screens * grid.clientHeight }, screens)
  await scrollTo(1.5)
  await expectOnlyNearDrawn(page)
  await scrollTo(0)
  await expectOnlyNearDrawn(page)
  expect((await decoded(page)).filter((name) => near.includes(name))).toHaveLength(near.length)

  // Down to the end faster than the phone can follow: what goes by is not worth the work
  await page.locator('.grid').evaluate(async (grid) => {
    window.work.decoded.length = 0
    window.work.hold()
    while (grid.scrollTop + grid.clientHeight < grid.scrollHeight - 1) {
      grid.scrollTop += 400
      await new Promise(requestAnimationFrame)
    }
    window.work.release()
  })
  const last = await expectOnlyNearDrawn(page)
  expect(last).toEqual(names.slice(-last.length))
  expect((await decoded(page)).length).toBeLessThan(40)
  expect(await page.evaluate(() => window.work.maxDecodings)).toBe(2)
  await expectAllReleased(page)

  const all = await grimer.trashOnDisk()
  const restored = names.at(-1)
  await grimer.restoreButton(restored).tap()
  await expect(grimer.trashItems).toHaveCount(299)
  await expectOnlyNearDrawn(page)
  expect(await grimer.contentOnDisk()).toEqual(pick(all, [restored]))
  expect(await grimer.trashOnDisk()).toEqual(pick(all, names.slice(0, -1)))

  await scrollTo(0)
  expect(await expectOnlyNearDrawn(page)).toEqual(near)
})

test('what is on screen comes first, whatever the user has gone past', async ({ grimer, page }) => {
  await openTrashWith(grimer, async () => {
    await addBigPhotos(page, 40)
    await page.evaluate(() => window.work.hold())
  })
  await expect.poll(() => decoded(page)).toEqual((await grimer.trashNames()).slice(0, 2))
  await page.locator('.grid').evaluate(async (grid) => {
    grid.scrollTop = 1.5 * grid.clientHeight
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame) // the cards know that they have moved
  })
  const visible = (await readCards(page)).filter(({ distance }) => distance === 0).map(({ name }) => name)
  await page.evaluate(() => window.work.release())
  await expectOnlyNearDrawn(page)
  expect((await decoded(page)).slice(2, 2 + visible.length)).toEqual(visible)
})

test('in the review every card shows its photo, and "Restore" does not make the others again', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg'])
  const colors = { '1.jpg': 'red', '2.jpg': 'yellow', '3.jpg': 'lime', '4.jpg': 'blue', '5.jpg': 'magenta' }
  const marked = []
  for (let i = 0; i < 4; i++) marked.push(await grimer.tapDelete())
  await page.evaluate(() => { window.work.decoded.length = 0 }) // checkPhoto() decodes too
  await grimer.reviewButton.tap()
  expect(await grimer.reviewNames()).toEqual(marked)
  await expect(grimer.reviewItems.locator('.media-card')).toHaveText(['', '', '', ''])
  const expectRightPhotos = async (names) => {
    for (const name of names) expect(await colorsOf(grimer, name, [[0.5, 0.1]])).toEqual([colors[name]])
  }
  await expectRightPhotos(marked)

  const [first, restored, third, last] = marked
  await grimer.restoreButton(restored).tap()
  await expect(grimer.reviewItems).toHaveCount(3)
  await page.waitForTimeout(300) // the time to make them again by mistake
  expect(await decoded(page)).toEqual(marked)
  expect(await grimer.reviewNames()).toEqual([first, third, last])
  await expectRightPhotos([first, third, last])

  await grimer.moveToTrashButton.tap()
  await expect(grimer.trashButton).toHaveText('Trash (3)')
  expect(await grimer.filesOnDisk()).toEqual(['1.jpg', restored])
})

test('a photo taken with the phone upright is upright, with its own proportions', async ({ grimer, page }) => {
  await openTrashWith(grimer, () => page.evaluate(async (trashFolder) => {
    // As a camera writes it: the pixels are lying on their side, and the EXIF data says to turn them clockwise
    const canvas = new OffscreenCanvas(1200, 600)
    const context = canvas.getContext('2d')
    context.fillStyle = 'red'
    context.fillRect(0, 0, 600, 600)
    context.fillStyle = 'blue'
    context.fillRect(600, 0, 600, 600)
    const jpeg = await canvas.convertToBlob({ type: 'image/jpeg' })
    const exif = new Uint8Array([
      0xff, 0xe1, 0, 34, ...new TextEncoder().encode('Exif\0\0II'), 42, 0, 8, 0, 0, 0,
      1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0 // one entry, the orientation: 6
    ])
    const trash = await (await navigator.storage.getDirectory()).getDirectoryHandle(trashFolder)
    const writable = await (await trash.getFileHandle('upright.jpg', { create: true })).createWritable()
    await writable.write(new Blob([jpeg.slice(0, 2), exif, jpeg.slice(2)]))
    await writable.close()
  }, TRASH_FOLDER))

  await expect(grimer.trashItems.locator('.media-card')).toHaveText('')
  const [top, bottom, left, right] = [[0.5, 0.1], [0.5, 0.7], [0.15, 0.4], [0.85, 0.4]] // it takes half of the width
  expect(await colorsOf(grimer, 'upright.jpg', [top, bottom, left, right])).toEqual(['red', 'blue', 'black', 'black'])
})

test('a video shows its first frame and a sign, with no player in the page', async ({ grimer, page }) => {
  await openTrashWith(grimer, async () => {
    await grimer.addPhotos(['red.webm'], { inTrash: true })
    await grimer.addPhotos(['blue.webm'], { hue: 240, inTrash: true })
    await grimer.addPhotos(['green.jpg'], { hue: 120, inTrash: true })
  })
  await expect(grimer.trashItems.locator('.media-card')).toHaveText(['', '', ''])
  await expect(page.locator('video')).toHaveCount(0)
  for (const [name, color, signs] of [['red.webm', 'red', 1], ['blue.webm', 'blue', 1], ['green.jpg', 'lime', 0]]) {
    expect(await colorsOf(grimer, name, [[0.5, 0.1]])).toEqual([color])
    await expect(card(grimer, name).locator('.video-sign')).toHaveCount(signs)
  }
  await expectAllReleased(page)
  expect(await page.evaluate(() => [window.work.players.length, window.work.maxPlayers])).toEqual([2, 1])
})

test('files that cannot be shown have their name and can be restored, and do not stop the others', async ({ grimer, page }) => {
  const broken = ['broken.jpg', 'broken.webm']
  await openTrashWith(grimer, async () => {
    await grimer.addPhotos([...broken, 'good.webm', 'good.jpg'], { inTrash: true })
    await page.evaluate(async ({ broken, trashFolder }) => {
      const trash = await (await navigator.storage.getDirectory()).getDirectoryHandle(trashFolder)
      for (const name of broken) {
        const writable = await (await trash.getFileHandle(name)).createWritable()
        await writable.write('not a picture')
        await writable.close()
      }
    }, { broken, trashFolder: TRASH_FOLDER })
  })
  await expect(grimer.trashItems.locator('.media-card').filter({ hasNotText: 'Loading' })).toHaveCount(4)
  for (const name of broken) await expect(grimer.trashItems.filter({ hasText: `Cannot show ${name}` })).toHaveCount(1)
  for (const name of ['good.webm', 'good.jpg']) await expect(card(grimer, name).locator('.media-card')).toHaveText('')
  await expectAllReleased(page)

  const all = await grimer.trashOnDisk()
  await grimer.trashItems.filter({ hasText: 'Cannot show broken.webm' }).getByRole('button', { name: 'Restore' }).tap()
  await expect(grimer.trashItems).toHaveCount(3)
  expect(await grimer.contentOnDisk()).toEqual(pick(all, ['broken.webm']))
})

test('a photo with some bytes missing is shown as in the swipe, or has its name if nothing of it can be seen', async ({ grimer, page }) => {
  const files = { 'end.jpg': ['red', 1], 'half.jpg': ['lime', 0.5], 'most.png': ['blue', 0.9], 'end.webp': ['red', 1] }
  await openTrashWith(grimer, () => page.evaluate(async ({ files, trashFolder }) => {
    const trash = await (await navigator.storage.getDirectory()).getDirectoryHandle(trashFolder)
    for (const [name, [color, part]] of Object.entries(files)) {
      const canvas = new OffscreenCanvas(400, 600)
      const context = canvas.getContext('2d')
      context.fillStyle = color
      context.fillRect(0, 0, 400, 600)
      const content = await canvas.convertToBlob({ type: `image/${name.split('.')[1].replace('jpg', 'jpeg')}` })
      const writable = await (await trash.getFileHandle(name, { create: true })).createWritable()
      await writable.write(content.slice(0, Math.floor(content.size * part) - 2))
      await writable.close()
    }
  }, { files, trashFolder: TRASH_FOLDER }))

  await expect(grimer.trashItems.filter({ hasText: 'Cannot show end.webp' })).toHaveCount(1)
  for (const name of ['end.jpg', 'half.jpg', 'most.png']) {
    await expect(card(grimer, name).locator('.media-card')).toHaveText('')
    expect(await colorsOf(grimer, name, [[0.5, 0.1]]), name).toEqual([files[name][0]])
  }
  await expectAllReleased(page)
})

test.describe('after an operation that fails, the photos still in the trash are shown again', () => {
  const colors = { '1.jpg': 'red', '2.jpg': 'yellow', '3.jpg': 'lime' }

  test.beforeEach(async ({ grimer }) => {
    await openTrashWith(grimer, () => grimer.addPhotos(Object.keys(colors), { inTrash: true }))
    await expectShown(grimer, colors)
  })

  /** Checks that these are the cards, each one with its photo. */
  async function expectShown(grimer, colors) {
    const names = Object.keys(colors)
    await expect(grimer.emptyTrashButton).toBeEnabled() // the operation is over, and these are the cards made after it
    await expect(grimer.trashItems.locator('.media-card')).toHaveText(names.map(() => ''))
    expect((await grimer.trashNames()).sort()).toEqual(names)
    for (const name of names) expect(await colorsOf(grimer, name, [[0.5, 0.1]]), name).toEqual([colors[name]])
  }

  test('"Empty trash" when a photo has been replaced: the new one is there to be checked', async ({ grimer }) => {
    await grimer.addPhotos(['2.jpg'], { hue: 240, inTrash: true })
    const all = await grimer.trashOnDisk()
    await grimer.emptyTrashButton.tap()
    await expect.poll(() => grimer.dialogs.at(-1)).toBe('The trash has changed, so nothing was deleted. Check it and try again.')
    await expectShown(grimer, { ...colors, '2.jpg': 'blue' })
    expect(await grimer.trashOnDisk()).toEqual(all)
    expect(await grimer.contentOnDisk()).toEqual({})
  })

  test('"Restore" and "Restore all" with a file in use', async ({ grimer }) => {
    const all = await grimer.trashOnDisk()
    const unlock = await grimer.lockFile('2.jpg', { inTrash: true })
    await grimer.restoreButton('2.jpg').tap()
    await expect.poll(() => grimer.dialogs.at(-1)).toBe('Restored 0 files. Failed: 1')
    await expectShown(grimer, colors)
    expect(await grimer.trashOnDisk()).toEqual(all)
    expect(await grimer.contentOnDisk()).toEqual({})

    await grimer.restoreAllButton.tap()
    await expect.poll(() => grimer.dialogs.at(-1)).toBe('Restored 2 files. Failed: 1')
    await expectShown(grimer, { '2.jpg': 'yellow' })
    expect(await grimer.trashOnDisk()).toEqual(pick(all, ['2.jpg']))
    expect(await grimer.contentOnDisk()).toEqual(pick(all, ['1.jpg', '3.jpg']))
    await unlock()
  })
})

test('"Restore" and "Back" work while the thumbnails are being made, and nothing stays in memory', async ({ grimer, page }) => {
  await openTrashWith(grimer, async () => {
    await addBigPhotos(page, 40)
    await page.evaluate(() => window.work.hold())
  })
  const names = await grimer.trashNames()
  const all = await grimer.trashOnDisk()
  await expect.poll(() => page.evaluate(() => window.work.decodings)).toBe(2)
  await expect(card(grimer, names[0]).locator('.media-card')).toHaveText('Loading...')

  await grimer.restoreButton(names[0]).tap() // it is being decoded
  await grimer.restoreButton(names[3]).tap() // it is waiting
  await expect(grimer.trashItems).toHaveCount(38)
  expect(await grimer.contentOnDisk()).toEqual(pick(all, [names[0], names[3]]))
  await grimer.leaveTrashButton.tap()
  await expect(grimer.trashTitle).toBeHidden()
  await page.evaluate(() => window.work.release())
  await expectAllReleased(page)

  // The same work again, and this time a file disappears before its turn
  await page.evaluate(() => window.work.hold())
  await grimer.trashButton.tap()
  await expect.poll(() => page.evaluate(() => window.work.decodings)).toBe(2)
  const gone = (await grimer.trashNames())[4]
  await page.evaluate(async ({ gone, trashFolder }) => {
    await (await (await navigator.storage.getDirectory()).getDirectoryHandle(trashFolder)).removeEntry(gone)
    window.work.release()
  }, { gone, trashFolder: TRASH_FOLDER })
  await expect(grimer.trashItems.filter({ hasText: `Cannot show ${gone}` })).toHaveCount(1)
  await expect(grimer.trashItems.filter({ hasText: 'Cannot show' })).toHaveCount(1)
  await expectAllReleased(page)
})
