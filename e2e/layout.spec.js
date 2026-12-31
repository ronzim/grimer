import { expect, test } from './support/grimer'

/** Checks that the elements are whole on the screen and that none covers another. Returns their boxes. */
async function expectApart(page, elements) {
  const { width, height } = page.viewportSize()
  const boxes = await Promise.all(elements.map((element) => element.boundingBox()))
  for (const [i, a] of boxes.entries()) {
    expect(a.x).toBeGreaterThanOrEqual(0)
    expect(a.y).toBeGreaterThanOrEqual(0)
    expect(a.x + a.width).toBeLessThanOrEqual(width)
    expect(a.y + a.height).toBeLessThanOrEqual(height)
    for (const b of boxes.slice(i + 1)) {
      const isApart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y
      expect(isApart, `${JSON.stringify(a)} and ${JSON.stringify(b)}`).toBe(true)
    }
  }
  return boxes
}

for (const inset of [0, 48]) {
  test(`bottom buttons stay above a ${inset}px system bar`, async ({ grimer }) => {
    await grimer.open(['1.jpg', '2.jpg'])
    await grimer.setBottomInset(inset)
    const spaceBelow = (button) => button.evaluate((el) => window.innerHeight - el.getBoundingClientRect().bottom)

    await expect.poll(() => spaceBelow(grimer.keepButton)).toBeGreaterThanOrEqual(inset + 10)
    await expect.poll(() => spaceBelow(grimer.deleteButton)).toBeGreaterThanOrEqual(inset + 10)

    await grimer.tapDelete()
    await grimer.reviewButton.tap()
    await expect.poll(() => spaceBelow(grimer.moveToTrashButton)).toBeGreaterThanOrEqual(inset + 10)

    await grimer.moveToTrashButton.tap()
    await grimer.trashButton.tap()
    await expect.poll(() => spaceBelow(grimer.emptyTrashButton)).toBeGreaterThanOrEqual(inset + 10)
  })
}

test('the page may use the whole screen: without this, phones do not tell how tall the system bar is', async ({ grimer, page }) => {
  await grimer.open(['1.jpg'])
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/)
})

for (const [width, height] of [[320, 640], [390, 800], [800, 360], [1280, 800]]) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height } })

    test('buttons, counter and photo do not overlap, and "Undo" never moves', async ({ grimer, page }) => {
      await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
      const undoPlace = await grimer.undoButton.boundingBox()
      await grimer.tapDelete()
      await grimer.reviewButton.tap()
      await grimer.moveToTrashButton.tap()
      await grimer.tapDelete()
      await expect(grimer.trashButton).toBeVisible()

      const elements = [grimer.undoButton, grimer.counter, grimer.reviewButton, grimer.trashButton, grimer.keepButton, grimer.deleteButton]
      for (const element of elements) { // no need for a folder of thousands of photos: only the space they take matters
        await element.evaluate((el) => { el.textContent = el.textContent.replace(/\d+/g, '9999') })
      }
      await expect(grimer.counter).toHaveText('9999 / 9999')
      await expect(grimer.reviewButton).toHaveText('Review 9999 marked')
      await expect(grimer.trashButton).toHaveText('Trash (9999)')

      const [undoBox] = await expectApart(page, [...elements, page.locator('.card-area')])
      expect(undoBox).toEqual(undoPlace)

      await grimer.keepButton.tap()
      await grimer.keepButton.tap()
      await grimer.backButton.tap()
      await expect(grimer.allDone).toBeVisible()
      const atEnd = [grimer.undoButton, grimer.allDone, grimer.reviewAtEndButton, grimer.trashButton, grimer.sortOrder, grimer.includeSubfolders, grimer.openFolderButton]
      const [undoAtEnd] = await expectApart(page, atEnd)
      expect(undoAtEnd).toEqual(undoPlace)

      await page.setViewportSize({ width: 640, height: 300 }) // a small phone held sideways, with the address bar
      await expectApart(page, atEnd)
    })

    test('the message about the skipped files is whole, and covers and moves nothing', async ({ grimer, page }) => {
      await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
      await grimer.tapDelete()
      await grimer.reviewButton.tap()
      await grimer.moveToTrashButton.tap()
      await grimer.addFile('1.heic', 'x')
      const controls = [grimer.undoButton, grimer.keepButton, grimer.deleteButton]
      const places = () => Promise.all(controls.map((control) => control.boundingBox()))
      const isWhole = () => grimer.skipped.evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)
      const withoutMessage = await places()

      await grimer.reopen()
      await expect(grimer.skipped).toHaveText('Skipped 1 file: 1 HEIC')
      await grimer.tapDelete()
      const elements = [...controls, grimer.counter, grimer.reviewButton, grimer.trashButton, page.locator('.card-area'), grimer.skipped]
      for (const element of elements.slice(3, 6)) {
        await element.evaluate((el) => { el.textContent = el.textContent.replace(/\d+/g, '9999') })
      }
      for (const [text, fits] of [
        ['Skipped 12 files: 10 HEIC, 2 DNG', true],
        ['Skipped 12345 files: 12000 HEIC, 200 DNG, 100 AVI, 20 TIFF, 10 MPEG, 5 CR2, 5 HEIF, 5 WMV', false]
      ]) {
        await grimer.skipped.evaluate((el, text) => { el.textContent = text }, text)
        await expectApart(page, elements)
        expect(await places()).toEqual(withoutMessage)
        if (fits) expect(await isWhole()).toBe(true)
      }

      await grimer.keepButton.tap()
      await grimer.backButton.tap()
      const atEnd = [grimer.undoButton, grimer.allDone, grimer.skipped, grimer.reviewAtEndButton, grimer.trashButton, grimer.sortOrder, grimer.includeSubfolders, grimer.openFolderButton]
      for (const size of [{ width, height }, { width: 640, height: 300 }]) {
        await page.setViewportSize(size)
        await grimer.skipped.evaluate((el) => { el.textContent = 'Skipped 12345 files: 12000 HEIC, 200 DNG, 100 AVI, 20 TIFF, 10 MPEG, 5 CR2, 5 HEIF, 5 WMV' })
        await expectApart(page, atEnd)
        expect(await isWhole()).toBe(true)
      }
    })

    test('the first screen fits, also with a session to resume', async ({ grimer, page }) => {
      await page.goto('')
      const elements = [page.getByRole('heading'), grimer.introText, grimer.sortOrder, grimer.includeSubfolders, grimer.openFolderButton]
      await expectApart(page, elements)

      await grimer.open(['1.jpg', '2.jpg'])
      await grimer.tapDelete()
      await page.goto('')
      await grimer.introText.evaluate((el) => { el.textContent = el.textContent.replace(/\d+/g, '9999') })
      for (const folderName of ['Camera', 'Holidays in the mountains, summer 2026 (copy)']) {
        await grimer.resumeButton.evaluate((el, name) => { el.textContent = `Resume ${name}` }, folderName)
        for (const size of [{ width, height }, { width: 640, height: 300 }]) {
          await page.setViewportSize(size)
          await expectApart(page, [...elements, grimer.resumeButton])
          const isWhole = await grimer.resumeButton.evaluate((el) => el.scrollWidth <= el.clientWidth)
          expect(isWhole).toBe(folderName === 'Camera')
        }
      }
    })
  })
}

test('on a phone held sideways the first and the last screen fit', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  await grimer.tapDelete()
  await grimer.reviewButton.tap()
  await grimer.moveToTrashButton.tap()
  await grimer.tapDelete()
  await grimer.tapKeep()
  await grimer.backButton.tap()
  await page.setViewportSize({ width: 800, height: 300 })
  for (const item of [grimer.allDone, grimer.reviewAtEndButton, grimer.trashButton, grimer.sortOrder, grimer.includeSubfolders, grimer.openFolderButton]) {
    await expect(item).toBeInViewport({ ratio: 1 })
  }

  await page.goto('')
  for (const item of [page.getByRole('heading'), grimer.introText, grimer.resumeButton, grimer.sortOrder, grimer.includeSubfolders, grimer.openFolderButton]) {
    await expect(item).toBeInViewport({ ratio: 1 })
  }
})
