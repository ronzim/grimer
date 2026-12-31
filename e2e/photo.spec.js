import { expect, test } from './support/grimer'

const PHOTOS = ['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg']

/** Opens the folder and keeps the first two photos, to stop at the third while it is still being read. */
async function openAtSlowPhoto(grimer) {
  await grimer.open(PHOTOS)
  const order = await grimer.folderOrder()
  const slow = order[2]
  const release = await grimer.hold('getFile', slow)
  await grimer.tapKeep()
  await grimer.tapKeep()
  return { slow, next: order[3], release }
}

/** Deletes the marked photos and checks that only the `removed` ones left the disk. */
async function expectOnlyDeleted(grimer, removed) {
  await grimer.reviewButton.tap()
  await grimer.moveToTrashButton.tap()
  await expect(grimer.reviewTitle).toBeHidden()
  expect(await grimer.filesOnDisk()).toEqual(PHOTOS.filter((name) => !removed.includes(name)))
}

/** Records what is on screen and when, in `window.timeline`. To be called before opening the folder. */
async function recordTimeline(page) {
  await page.addInitScript(() => {
    const timeline = { drawn: {}, enabled: {}, covered: [], presses: [] }
    window.timeline = timeline
    const current = () => document.querySelector('.media-card:not(.preloading)')
    new PerformanceObserver((list) => {
      for (const { element, renderTime, intersectionRect } of list.getEntries()) {
        if (element) timeline.drawn[element.alt] ??= { at: renderTime, left: intersectionRect.left, right: intersectionRect.right }
      }
    }).observe({ type: 'element' })
    new MutationObserver(() => {
      // Not left to the app: this must tell when a photo is drawn even if the app does not care
      for (const img of document.querySelectorAll('.card-wrapper img:not([elementtiming])')) img.setAttribute('elementtiming', 'photo')
      const name = current()?.querySelector('img')?.alt
      if (!name) return
      if (current().textContent.includes('Loading')) timeline.covered.push(name)
      if (document.querySelector('.btn-del').ariaDisabled === 'false') timeline.enabled[name] ??= performance.now()
    }).observe(document, { subtree: true, childList: true, attributes: true })
    window.addEventListener('pointerdown', (e) => timeline.presses.push(e.timeStamp), true)
  })
  return () => page.evaluate(() => window.timeline)
}

/** Records the object URLs in use, in `window.urls`. To be called before opening the folder. */
async function recordUrls(page) {
  await page.addInitScript(() => {
    window.urls = new Set()
    window.maxUrls = 0
    const { createObjectURL, revokeObjectURL } = URL
    URL.createObjectURL = (file) => {
      const url = createObjectURL(file)
      window.urls.add(url)
      window.maxUrls = Math.max(window.maxUrls, window.urls.size)
      return url
    }
    URL.revokeObjectURL = (url) => {
      window.urls.delete(url)
      revokeObjectURL(url)
    }
  })
}

test('a slow photo never takes the place of the next one', async ({ grimer, page }) => {
  await recordUrls(page)
  const { next, release } = await openAtSlowPhoto(grimer)
  await expect(grimer.media).toHaveText('Loading...')
  await expect(grimer.photo).toBeHidden() // the previous one is gone

  await grimer.keepButton.tap()
  await expect(grimer.photo).toHaveAttribute('alt', next)
  await grimer.checkPhoto({ painted: true })

  await release()
  await page.waitForTimeout(300) // the time to show it by mistake
  await expect(grimer.photo).toHaveAttribute('alt', next)
  await grimer.checkPhoto({ painted: true })
  expect(await page.evaluate(() => window.urls.size)).toBe(2) // this one and the one after it

  expect(await grimer.tapDelete()).toBe(next)
  await expectOnlyDeleted(grimer, [next])
})

test('"Delete" and a right swipe do nothing until the photo is visible', async ({ grimer }) => {
  const { slow, release } = await openAtSlowPhoto(grimer)
  await expect(grimer.deleteButton).toBeDisabled()
  const place = await grimer.card.boundingBox()
  await grimer.deleteButton.tap({ force: true })
  await grimer.swipe(200)
  await expect.poll(() => grimer.card.boundingBox()).toEqual(place)
  await grimer.deleteButton.press('Enter')
  await expect(grimer.media).toHaveText('Loading...')
  await expect(grimer.reviewButton).toBeHidden()

  await release()
  await expect(grimer.photo).toHaveAttribute('alt', slow)
  expect(await grimer.swipeRight()).toBe(slow)
  await expectOnlyDeleted(grimer, [slow])
})

test('a left swipe keeps a photo that is not visible yet', async ({ grimer }) => {
  const { next } = await openAtSlowPhoto(grimer)
  await grimer.swipe(-200)
  await expect(grimer.photo).toHaveAttribute('alt', next)
  await expect(grimer.reviewButton).toBeHidden()
})

test('a choice that starts before the photo is visible and ends after does not mark it', async ({ grimer }) => {
  const { slow, release } = await openAtSlowPhoto(grimer)
  const { x, y, width, height } = await grimer.deleteButton.boundingBox()
  await grimer.touch('touchStart', [100, 400])
  await grimer.moveTouch([[100, 400]], [[300, 400]])
  await release()
  await expect(grimer.deleteButton).toBeEnabled()
  await expect(grimer.card).not.toContainText('DELETE')
  await grimer.touch('touchEnd')
  await expect(grimer.photo).toHaveAttribute('alt', slow)
  await expect(grimer.reviewButton).toBeHidden()

  // The same with the button, on the last photo
  const last = (await grimer.folderOrder())[4]
  const releaseLast = await grimer.hold('getFile', last)
  await grimer.tapKeep()
  await grimer.tapKeep()
  await expect(grimer.media).toHaveText('Loading...')
  await grimer.touch('touchStart', [x + width / 2, y + height / 2])
  await releaseLast()
  await expect(grimer.deleteButton).toBeEnabled()
  await grimer.touch('touchEnd')
  await expect(grimer.reviewButton).toBeHidden()
  await expect(grimer.photo).toHaveAttribute('alt', last)

  expect(await grimer.tapDelete()).toBe(last)
  await grimer.moveToTrashButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await grimer.filesOnDisk()).toEqual(PHOTOS.filter((name) => name !== last))
})

test('"Delete" gets active after the photo is drawn, in its place', async ({ grimer, page }) => {
  const timeline = await recordTimeline(page)
  await grimer.open(PHOTOS)
  const order = await grimer.folderOrder()
  await grimer.tapKeep()
  await expect(grimer.deleteButton).toBeEnabled()
  await grimer.drag([25, 400], [405, 400]) // far enough to leave almost nothing of the card on screen
  await expect(grimer.photo).toHaveAttribute('alt', order[2])
  await grimer.tapKeep()
  await grimer.tapKeep()
  await expect(grimer.deleteButton).toBeEnabled()

  const { drawn, enabled } = await timeline()
  const { x, width } = await grimer.photo.boundingBox()
  for (const name of order) {
    expect(enabled[name], name).toBeGreaterThanOrEqual(drawn[name].at)
    expect(drawn[name].left, name).toBeCloseTo(x, -1)
    expect(drawn[name].right, name).toBeCloseTo(x + width, -1)
  }
})

test('the photo is decoded together with the page: "Delete" must not turn on before it can be seen', async ({ grimer }) => {
  await grimer.open(PHOTOS)
  // The attribute, because the browser of the tests draws the photo together with the page whatever its value is
  for (let i = 0; i < 2; i++) {
    await expect(grimer.photo).toHaveAttribute('decoding', 'sync')
    await grimer.tapKeep()
  }
})

test('two quick taps on "Delete" with huge photos do not mark a photo that was not on screen', async ({ grimer, page }) => {
  test.slow() // creating them takes seconds
  const timeline = await recordTimeline(page)
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'], { scale: 20 })
  const [first, second, third] = await grimer.folderOrder()
  const { x, y } = await grimer.deleteButton.boundingBox()
  await page.touchscreen.tap(x + 20, y + 20)
  await page.waitForTimeout(100)
  await page.touchscreen.tap(x + 20, y + 20)
  await expect.poll(async () => Object.keys((await timeline()).drawn)).toContain(second)
  await expect(grimer.deleteButton).toBeEnabled()

  const { drawn, covered, presses } = await timeline()
  const removed = drawn[second].at < presses[1] ? [first, second] : [first] // a fast computer may draw it in time
  await grimer.reviewButton.tap()
  await grimer.moveToTrashButton.tap()
  await expect(grimer.reviewTitle).toBeHidden()
  expect(await grimer.filesOnDisk()).toEqual([first, second, third].filter((name) => !removed.includes(name)).sort())
  expect(covered).toContain(second) // the first tap shows at once, without waiting for the next photo
})

test('a press that waits while the browser is busy is about what was on screen when it happened', async ({ grimer, page }) => {
  const { slow, release } = await openAtSlowPhoto(grimer)
  await page.evaluate(() => { window.earlyPress = new PointerEvent('pointerdown', { bubbles: true, isPrimary: true }) })
  await release()
  await expect(grimer.deleteButton).toBeEnabled()
  await grimer.deleteButton.evaluate((button) => {
    button.dispatchEvent(window.earlyPress)
    button.click()
  })
  await expect(grimer.photo).toHaveAttribute('alt', slow)
  await expect(grimer.reviewButton).toBeHidden()

  await grimer.deleteButton.evaluate((button) => button.click()) // without a press, like a screen reader
  await expect(grimer.photo).not.toHaveAttribute('alt', slow)
  await expectOnlyDeleted(grimer, [slow])
})

test('keyboard: one press is one choice, and only if it starts when the photo is visible', async ({ grimer, page }) => {
  const { slow, next, release } = await openAtSlowPhoto(grimer)
  await grimer.deleteButton.focus()
  await page.keyboard.down('Space')
  await release()
  await expect(grimer.deleteButton).toBeEnabled()
  await page.keyboard.up('Space')
  await expect(grimer.photo).toHaveAttribute('alt', slow)
  await expect(grimer.reviewButton).toBeHidden()

  await page.keyboard.down('Enter')
  await expect(grimer.photo).toHaveAttribute('alt', next)
  await expect(grimer.deleteButton).toBeEnabled()
  for (let i = 0; i < 3; i++) await page.keyboard.down('Enter') // held down, it repeats
  await page.keyboard.up('Enter')
  await expect(grimer.photo).toHaveAttribute('alt', next)

  await page.keyboard.down('Space')
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  await expect(grimer.photo).not.toHaveAttribute('alt', next)
  await expectOnlyDeleted(grimer, [slow, next])
})

test('a video can be judged as soon as its metadata is read', async ({ grimer, page }) => {
  // What happens on a phone that saves data
  await page.addInitScript(() => window.addEventListener('loadeddata', (e) => e.stopImmediatePropagation(), true))
  await grimer.open(['a.webm', 'b.webm'])
  const [kept] = await grimer.folderOrder()
  const first = await grimer.video.getAttribute('src')
  await grimer.keepButton.tap()
  await expect(grimer.video).not.toHaveAttribute('src', first)
  await grimer.deleteButton.tap()

  await expect(grimer.reviewItems).toHaveCount(1)
  await grimer.moveToTrashButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await grimer.filesOnDisk()).toEqual([kept])
})

test('a video without a picture shows its name', async ({ grimer, page }) => {
  await page.goto('')
  await page.evaluate(async () => { // a second of silence, in WAV format
    const header = new DataView(new ArrayBuffer(44))
    const text = (at, value) => [...value].forEach((char, i) => header.setUint8(at + i, char.charCodeAt()))
    text(0, 'RIFF'); header.setUint32(4, 8036, true); text(8, 'WAVEfmt '); header.setUint32(16, 16, true)
    header.setUint16(20, 1, true); header.setUint16(22, 1, true); header.setUint32(24, 8000, true)
    header.setUint32(28, 8000, true); header.setUint16(32, 1, true); header.setUint16(34, 8, true)
    text(36, 'data'); header.setUint32(40, 8000, true)
    const file = await (await navigator.storage.getDirectory()).getFileHandle('sound.webm', { create: true })
    const writable = await file.createWritable()
    await writable.write(new Blob([header, new Uint8Array(8000).fill(128)]))
    await writable.close()
  })
  await grimer.reopen()
  await expect(grimer.media).toHaveText(/^sound\.webm.*Preview not available$/)
  await expect(grimer.deleteButton).toBeEnabled()
})

test('"Delete" works with unusual pictures and after coming back from the review', async ({ grimer, page }) => {
  await page.goto('')
  await page.evaluate(async () => {
    const folder = await navigator.storage.getDirectory()
    const picture = (width, height, color) => {
      const canvas = new OffscreenCanvas(width, height)
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = color
      ctx.fillRect(0, 0, width, height)
      return canvas.convertToBlob()
    }
    const gif = 'R0lGODlhAQABAPAAAP8AAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAQABAAACAkQBACH5BAAKAAAALAAAAAABAAEAgAD/AAAAAAICRAEAOw=='
    const files = {
      'tiny.png': await picture(1, 1, 'red'),
      'line.png': await picture(3000, 1, 'red'),
      'transparent.png': await picture(400, 600, 'transparent'),
      'black.png': await picture(400, 600, 'black'),
      'same.png': await picture(400, 600, 'black'),
      'animated.gif': await (await fetch(`data:image/gif;base64,${gif}`)).blob()
    }
    for (const [name, content] of Object.entries(files)) {
      const writable = await (await folder.getFileHandle(name, { create: true })).createWritable()
      await writable.write(content)
      await writable.close()
    }
  })
  await grimer.reopen()
  const order = await grimer.folderOrder()
  for (const [i, name] of order.entries()) {
    await expect(grimer.photo).toHaveAttribute('alt', name)
    await expect(grimer.deleteButton).toBeEnabled()
    if (i > 0) {
      await grimer.reviewButton.tap()
      await grimer.backButton.tap()
      await expect(grimer.photo).toHaveAttribute('alt', name)
      await expect(grimer.deleteButton).toBeEnabled()
    }
    await grimer.deleteButton.tap()
  }
  expect(await grimer.reviewNames()).toEqual(order)
})

test('"Delete" works even if the browser does not tell when a photo is drawn', async ({ grimer, page }) => {
  await page.addInitScript(() => Object.defineProperty(PerformanceObserver, 'supportedEntryTypes', { value: [] }))
  await grimer.open(PHOTOS)
  const removed = [await grimer.tapDelete(), await grimer.swipeRight()]
  await expectOnlyDeleted(grimer, removed)
})

for (const [problem, breakFile] of [
  ['is corrupted', async (name) => {
    const folder = await navigator.storage.getDirectory()
    const writable = await (await folder.getFileHandle(name)).createWritable()
    await writable.write('not a picture')
    await writable.close()
  }],
  ['has disappeared', async (name) => (await navigator.storage.getDirectory()).removeEntry(name)]
]) {
  test(`a photo that ${problem} shows its name and does not block the others`, async ({ grimer, page }) => {
    await grimer.open(PHOTOS)
    const order = await grimer.folderOrder()
    const broken = [order[2], order[3]]
    for (const name of broken) await page.evaluate(breakFile, name)
    const removed = [await grimer.tapDelete()]
    await grimer.tapKeep()

    await expect(grimer.media).toHaveText(new RegExp(`^${broken[0]}.*Preview not available$`))
    await grimer.keepButton.tap()
    await expect(grimer.media).toHaveText(new RegExp(`^${broken[1]}.*Preview not available$`))
    await expect(grimer.deleteButton).toBeEnabled()
    await grimer.swipe(200)
    await expect(grimer.photo).toHaveAttribute('alt', order[4])
    removed.push(broken[1], await grimer.tapDelete())

    await expect(grimer.reviewItems.locator('.media-card')).toHaveText(['', `Cannot show ${broken[1]}`, ''])
    const all = await grimer.filesOnDisk()
    await grimer.moveToTrashButton.tap()
    await expect.poll(() => grimer.dialogs.at(-1)).toMatch(/^Moved/)
    expect(await grimer.filesOnDisk()).toEqual(all.filter((name) => !removed.includes(name)))
  })
}

test('only the next photo is preloaded, each file is shown with one read and what is no longer needed is released', async ({ grimer, page }) => {
  await recordUrls(page)
  const names = Array.from({ length: 23 }, (_, i) => `${i + 1}.jpg`)
  const order = names.toReversed() // from the newest
  await page.goto('')
  await grimer.addPhotos(names)
  await page.evaluate(() => {
    window.reads = []
    const { getFile } = FileSystemFileHandle.prototype
    FileSystemFileHandle.prototype.getFile = function () {
      window.reads.push(this.name)
      return getFile.call(this)
    }
  })
  await grimer.openFolderButton.tap()
  await expect(grimer.deleteButton).toBeEnabled()
  const readsForDates = await page.evaluate((count) => window.reads.splice(0, count), names.length)
  expect(readsForDates.sort()).toEqual(names.sort())
  const reads = () => page.evaluate(() => window.reads)
  await expect.poll(reads).toEqual(order.slice(0, 2))

  for (let i = 1; i <= 20; i++) {
    await grimer.keepButton.tap()
    await expect.poll(reads).toEqual(order.slice(0, i + 2))
  }
  expect(await page.evaluate(() => window.maxUrls)).toBe(2)

  const removed = [order[20], order[21], order[22]]
  for (const name of removed) expect(await grimer.tapDelete()).toBe(name)
  expect(await grimer.reviewNames()).toEqual(removed)
  await grimer.moveToTrashButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await page.evaluate(() => window.urls.size)).toBe(0)
  expect(await grimer.filesOnDisk()).toEqual(order.slice(0, 20).sort())
})
