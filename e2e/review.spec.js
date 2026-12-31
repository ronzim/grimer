import { expect, test } from './support/grimer'

test('review midway: "Back" resumes from the same photo and keeps the choices', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
  await expect(grimer.reviewButton).toBeHidden()
  const removed = [await grimer.swipeRight()]
  const kept = [await grimer.swipeLeft()]
  const next = await grimer.photoName()

  await grimer.reviewButton.tap()
  expect(await grimer.reviewNames()).toEqual(removed)
  await grimer.backButton.tap()
  await expect(grimer.photo).toHaveAttribute('alt', next)

  kept.push(await grimer.tapKeep())
  removed.push(await grimer.tapDelete())
  expect(await grimer.reviewNames()).toEqual(removed)
  await grimer.moveToTrashButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await grimer.filesOnDisk()).toEqual(kept.sort())
})

test('review midway: after the deletion it resumes from the same photo', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
  const all = await grimer.filesOnDisk()
  const first = await grimer.tapDelete()
  const kept = [await grimer.tapKeep()]
  const next = await grimer.photoName()

  await grimer.reviewButton.tap()
  await grimer.moveToTrashButton.tap()
  await expect(grimer.photo).toHaveAttribute('alt', next)
  await expect(grimer.reviewButton).toBeHidden()
  expect(await grimer.filesOnDisk()).toEqual(all.filter((name) => name !== first))

  expect(await grimer.tapDelete()).toBe(next)
  kept.push(await grimer.tapKeep())
  expect(await grimer.reviewNames()).toEqual([next])
  await grimer.moveToTrashButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await grimer.filesOnDisk()).toEqual(kept.sort())
})

test('end of the folder: "Back" offers only the review and a swipe changes nothing', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  const removed = [await grimer.tapDelete(), await grimer.tapDelete()]
  const kept = await grimer.tapKeep()

  await grimer.backButton.tap()
  await expect(grimer.allDone).toBeVisible()
  await expect(grimer.keepButton).toBeHidden()
  await expect(grimer.deleteButton).toBeHidden()

  await grimer.swipe(200)
  await grimer.swipe(-200)
  await expect(grimer.allDone).toBeVisible()
  await grimer.reviewAtEndButton.tap()
  expect(await grimer.reviewNames()).toEqual(removed)
  await grimer.moveToTrashButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await grimer.filesOnDisk()).toEqual([kept])
})

test('a tap right after the last choice does not confirm the review, one a little later does', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', '2.jpg'])
  const all = await grimer.contentOnDisk()
  await grimer.tapDelete()
  await page.clock.install()
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000)) // the speed of the test does not matter

  await grimer.deleteButton.tap()
  await expect(grimer.reviewTitle).toBeVisible()
  // On some screens the two buttons overlap, so a double tap on the first one ends here
  const { x, y, width, height } = await grimer.moveToTrashButton.boundingBox()
  const tapMoveToTrash = () => page.touchscreen.tap(x + width / 2, y + height / 2)
  for (const time of [0, 300, 299]) { // up to a millisecond before it is ready
    await page.clock.runFor(time)
    await expect(grimer.moveToTrashButton).toBeDisabled()
    await tapMoveToTrash()
  }
  await page.waitForTimeout(300) // the time to move them by mistake
  await expect(grimer.reviewItems).toHaveCount(2)
  expect(await grimer.contentOnDisk()).toEqual(all)

  await page.clock.runFor(1)
  await tapMoveToTrash()
  await expect(grimer.trashButton).toHaveText('Trash (2)')
  expect(grimer.dialogs).toEqual(['Moved 2 files to trash.'])
  expect(await grimer.trashOnDisk()).toEqual(all)
})

test('the review tells how much space the marked photos take, also after "Restore"', async ({ grimer, page }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
  const spaceOf = (names) => page.evaluate(async (names) => {
    const folder = await navigator.storage.getDirectory()
    let bytes = 0
    for (const name of names) bytes += (await (await folder.getFileHandle(name)).getFile()).size
    return `${Math.round(bytes / 1000)} KB`
  }, names)
  const [first, second, third] = [await grimer.tapDelete(), await grimer.tapDelete(), await grimer.tapDelete()]
  const spaces = [await spaceOf([first, second, third]), await spaceOf([second, third]), await spaceOf([third])]
  expect(new Set(spaces).size).toBe(3)
  const summary = page.locator('footer p')

  await grimer.reviewButton.tap()
  await expect(summary).toHaveText(`3 items selected, ${spaces[0]}`)
  await grimer.backButton.tap()

  // "Restore" while the space is still being calculated: the result that arrives late is not shown
  const release = await grimer.hold('getFile', first)
  await grimer.reviewButton.tap()
  await expect(summary).toHaveText('3 items selected')
  await grimer.reviewItems.first().getByRole('button', { name: 'Restore' }).tap()
  await expect(summary).toHaveText(`2 items selected, ${spaces[1]}`)
  await release()
  await page.waitForTimeout(300) // the time to show it by mistake
  await expect(summary).toHaveText(`2 items selected, ${spaces[1]}`)

  await grimer.restoreButton(second).tap()
  await expect(summary).toHaveText(`1 item selected, ${spaces[2]}`)
  await grimer.backButton.tap()
  await expect(grimer.reviewButton).toHaveText('Review 1 marked')
  await expect(grimer.counter).toHaveText('4 / 4')
})
