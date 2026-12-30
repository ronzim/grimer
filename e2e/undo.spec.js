import { expect, pick, test } from './support/grimer'

const PHOTOS = ['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg']

/** Checks which photo is on screen, the counter and how many photos are marked. */
async function expectAt(grimer, name, counter, markedCount) {
  await expect(grimer.photo).toHaveAttribute('alt', name)
  await expect(grimer.counter).toHaveText(counter)
  if (markedCount > 0) await expect(grimer.reviewButton).toHaveText(`Review ${markedCount} marked`)
  else await expect(grimer.reviewButton).toBeHidden()
}

/** Moves the marked photos to the trash and checks what is in the folder and in the trash. `all` is the initial content. */
async function moveToTrash(grimer, all, trashed) {
  await grimer.moveToTrashButton.tap()
  await expect(grimer.reviewTitle).toBeHidden()
  expect(await grimer.contentOnDisk()).toEqual(pick(all, Object.keys(all).filter((name) => !trashed.includes(name))))
  expect(await grimer.trashOnDisk()).toEqual(pick(all, trashed))
}

test('"Undo" goes back up to the first photo and takes away each choice, then the new choices count', async ({ grimer }) => {
  await grimer.open(PHOTOS)
  const all = await grimer.contentOnDisk()
  const order = await grimer.folderOrder()
  await expectAt(grimer, order[0], '1 / 5', 0)
  await expect(grimer.undoButton).toBeDisabled()

  await grimer.tapDelete()
  await expectAt(grimer, order[1], '2 / 5', 1)
  await grimer.tapKeep()
  await expectAt(grimer, order[2], '3 / 5', 1)
  await grimer.swipeRight()
  await expectAt(grimer, order[3], '4 / 5', 2)
  await grimer.swipeLeft()
  await expectAt(grimer, order[4], '5 / 5', 2)

  await grimer.undoButton.tap()
  await expectAt(grimer, order[3], '4 / 5', 2)
  await grimer.undoButton.tap()
  await expectAt(grimer, order[2], '3 / 5', 1)
  await grimer.undoButton.tap()
  await expectAt(grimer, order[1], '2 / 5', 1)
  await grimer.undoButton.tap()
  await expectAt(grimer, order[0], '1 / 5', 0)
  await expect(grimer.undoButton).toBeDisabled()

  // The opposite of before
  expect(await grimer.swipeLeft()).toBe(order[0])
  expect(await grimer.swipeRight()).toBe(order[1])
  expect(await grimer.tapKeep()).toBe(order[2])
  expect(await grimer.tapDelete()).toBe(order[3])
  await expectAt(grimer, order[4], '5 / 5', 2)
  await grimer.tapKeep()
  expect(await grimer.reviewNames()).toEqual([order[1], order[3]])
  await moveToTrash(grimer, all, [order[1], order[3]])
})

test('"Undo" from "All Done!": after the review and after the move to the trash', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  const all = await grimer.contentOnDisk()
  const [first, second, last] = [await grimer.tapDelete(), await grimer.tapKeep(), await grimer.tapDelete()]
  await grimer.backButton.tap()
  await expect(grimer.allDone).toBeVisible()
  await expect(grimer.counter).toBeHidden()

  await grimer.undoButton.tap()
  await expectAt(grimer, last, '3 / 3', 1)
  await grimer.tapKeep()
  expect(await grimer.reviewNames()).toEqual([first])
  await moveToTrash(grimer, all, [first])
  await expect(grimer.allDone).toBeVisible()

  await grimer.undoButton.tap()
  await expectAt(grimer, last, '2 / 2', 0)
  await grimer.undoButton.tap()
  await expectAt(grimer, second, '1 / 2', 0)
  await expect(grimer.undoButton).toBeDisabled()
  await grimer.tapDelete()
  await grimer.tapDelete()
  expect(await grimer.reviewNames()).toEqual([second, last])
  await moveToTrash(grimer, all, [first, second, last])
  await expect(grimer.allDone).toBeVisible()
  await expect(grimer.undoButton).toBeDisabled() // no photo is left
})

test('"Undo" after "Move to trash" midway goes to the previous photo that is still in the folder', async ({ grimer }) => {
  await grimer.open(PHOTOS)
  const all = await grimer.contentOnDisk()
  const kept = await grimer.tapKeep()
  const trashed = [await grimer.tapDelete(), await grimer.tapDelete()]
  const next = await grimer.photoName()
  await expectAt(grimer, next, '4 / 5', 2)

  await grimer.reviewButton.tap()
  await grimer.backButton.tap()
  await expectAt(grimer, next, '4 / 5', 2)
  await grimer.reviewButton.tap()
  await moveToTrash(grimer, all, trashed)
  await expectAt(grimer, next, '2 / 3', 0)

  await grimer.undoButton.tap()
  await expectAt(grimer, kept, '1 / 3', 0)
  await expect(grimer.undoButton).toBeDisabled()
  await expect(grimer.trashButton).toHaveText('Trash (2)')

  await grimer.tapDelete()
  await expectAt(grimer, next, '2 / 3', 1)
  await grimer.tapKeep()
  await grimer.tapKeep()
  expect(await grimer.reviewNames()).toEqual([kept])
  await moveToTrash(grimer, all, [...trashed, kept])
})

test('two quick taps on "Undo" are two steps back, and more taps on the first photo do nothing', async ({ grimer, page }) => {
  await grimer.open(PHOTOS)
  const all = await grimer.contentOnDisk()
  const first = await grimer.tapKeep()
  const second = await grimer.tapDelete() // "Review 1 marked" goes away with the first tap
  await grimer.tapKeep()
  await grimer.undoButton.tap()
  await expectAt(grimer, (await grimer.folderOrder())[2], '3 / 5', 1)

  const { x, y, width, height } = await grimer.undoButton.boundingBox()
  const tapUndo = () => page.touchscreen.tap(x + width / 2, y + height / 2)
  await tapUndo()
  await tapUndo()
  await expectAt(grimer, first, '1 / 5', 0)
  await tapUndo()
  await tapUndo()
  await expectAt(grimer, first, '1 / 5', 0)

  await grimer.tapKeep()
  expect(await grimer.tapDelete()).toBe(second)
  await grimer.reviewButton.tap()
  expect(await grimer.reviewNames()).toEqual([second])
  await moveToTrash(grimer, all, [second])
})

test('"Undo" works right after a fast swipe, and marks nothing even if the review has just opened', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', '2.jpg'])
  const all = await grimer.contentOnDisk()
  const [first, last] = await grimer.folderOrder()
  const { x, y, width, height } = await grimer.undoButton.boundingBox()
  const flickAndUndo = async (dx) => {
    await expect(grimer.deleteButton).toBeEnabled()
    await grimer.drag([206 - dx / 2, 400], [206 + dx / 2, 400])
    await page.waitForTimeout(80)
    await page.touchscreen.tap(x + width / 2, y + height / 2)
  }
  for (const dx of [200, -200]) {
    await flickAndUndo(dx)
    await expectAt(grimer, first, '1 / 2', 0)
  }

  await grimer.tapKeep()
  await flickAndUndo(200) // the last photo: the tap finds the review instead of "Undo"
  expect(await grimer.reviewNames()).toEqual([last])
  await grimer.backButton.tap()
  await grimer.undoButton.tap()
  await expectAt(grimer, last, '2 / 2', 0)
  await grimer.undoButton.tap()
  await grimer.tapDelete()
  await grimer.tapKeep()
  expect(await grimer.reviewNames()).toEqual([first])
  await moveToTrash(grimer, all, [first])
})

test('a swipe that starts on "Undo" does nothing', async ({ grimer, page }) => {
  await grimer.open(PHOTOS)
  await grimer.tapDelete()
  const name = await grimer.photoName()
  const place = await grimer.card.boundingBox()
  const { x, y, width, height } = await grimer.undoButton.boundingBox()
  const start = [x + width / 2, y + height / 2]
  const ends = [[start[0] - 250, start[1]], [start[0] - 250, 400]]

  for (const end of ends) await grimer.drag(start, end)
  for (const end of [...ends, [start[0] + 200, start[1]]]) { // the mouse can go out of the window
    await page.mouse.move(...start)
    await page.mouse.down()
    await page.mouse.move(...end, { steps: 8 })
    await page.mouse.up()
  }
  await expect.poll(() => grimer.card.boundingBox()).toEqual(place)
  await expectAt(grimer, name, '2 / 5', 1)
})

test('after "Undo", "Delete" and a right swipe wait until the photo is visible again', async ({ grimer }) => {
  await grimer.open(PHOTOS)
  const all = await grimer.contentOnDisk()
  const [, seen, slow] = await grimer.folderOrder()
  const releaseSlow = await grimer.hold('getFile', slow)
  await grimer.tapKeep()
  await grimer.tapKeep()
  await expect(grimer.media).toHaveText('Loading...') // so the last photo that got on screen is the one before
  const releaseSeen = await grimer.hold('getFile', seen)
  await grimer.undoButton.tap()
  await expect(grimer.counter).toHaveText('2 / 5')

  await expect(grimer.media).toHaveText('Loading...')
  await expect(grimer.deleteButton).toBeDisabled()
  await grimer.deleteButton.tap({ force: true })
  await grimer.swipe(200)
  await grimer.deleteButton.press('Enter')
  await expect(grimer.counter).toHaveText('2 / 5')
  await expect(grimer.reviewButton).toBeHidden()

  await releaseSeen()
  expect(await grimer.tapDelete()).toBe(seen)
  await expect(grimer.deleteButton).toBeDisabled()
  await releaseSlow()
  expect(await grimer.tapDelete()).toBe(slow)

  // Back and forth on photos already seen: "Delete" gets active every time
  for (let i = 0; i < 2; i++) {
    await grimer.undoButton.tap()
    await grimer.undoButton.tap()
    expect(await grimer.tapKeep()).toBe(seen)
    expect(await grimer.tapDelete()).toBe(slow)
  }
  await grimer.reviewButton.tap()
  expect(await grimer.reviewNames()).toEqual([slow])
  await moveToTrash(grimer, all, [slow])
})
