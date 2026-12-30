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
  await grimer.deleteForeverButton.tap()
  await expect(grimer.reviewTitle).toBeHidden()
  expect(await grimer.filesOnDisk()).toEqual(PHOTOS.filter((name) => !removed.includes(name)))
}

test('a slow photo never takes the place of the next one', async ({ grimer, page }) => {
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
  await grimer.deleteForeverButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await grimer.filesOnDisk()).toEqual(PHOTOS.filter((name) => name !== last))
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
  await grimer.deleteForeverButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await grimer.filesOnDisk()).toEqual([kept])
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

    await expect(grimer.media).toHaveText(`Cannot show ${broken[0]}`)
    await grimer.keepButton.tap()
    await expect(grimer.media).toHaveText(`Cannot show ${broken[1]}`)
    await expect(grimer.deleteButton).toBeEnabled()
    await grimer.swipe(200)
    await expect(grimer.photo).toHaveAttribute('alt', order[4])
    removed.push(broken[1], await grimer.tapDelete())

    await expect(grimer.reviewItems.locator('.media-card')).toHaveText(['', `Cannot show ${broken[1]}`, ''])
    const all = await grimer.filesOnDisk()
    await grimer.deleteForeverButton.tap()
    await expect.poll(() => grimer.dialogs.at(-1)).toMatch(/^Deleted/)
    expect(await grimer.filesOnDisk()).toEqual(all.filter((name) => !removed.includes(name)))
  })
}

test('only the next photo is preloaded, each file is read once and what is no longer needed is released', async ({ grimer, page }) => {
  await page.addInitScript(() => {
    window.reads = []
    window.urls = new Set()
    window.maxUrls = 0
    const { getFile } = FileSystemFileHandle.prototype
    FileSystemFileHandle.prototype.getFile = function () {
      window.reads.push(this.name)
      return getFile.call(this)
    }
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
  await grimer.open(Array.from({ length: 23 }, (_, i) => `${i + 1}.jpg`))
  const order = await grimer.folderOrder()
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
  await grimer.deleteForeverButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await page.evaluate(() => window.urls.size)).toBe(0)
  expect(await grimer.filesOnDisk()).toEqual(order.slice(0, 20).sort())
})
