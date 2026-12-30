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
  await grimer.deleteForeverButton.tap()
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
  await grimer.deleteForeverButton.tap()
  await expect(grimer.photo).toHaveAttribute('alt', next)
  await expect(grimer.reviewButton).toBeHidden()
  expect(await grimer.filesOnDisk()).toEqual(all.filter((name) => name !== first))

  expect(await grimer.tapDelete()).toBe(next)
  kept.push(await grimer.tapKeep())
  expect(await grimer.reviewNames()).toEqual([next])
  await grimer.deleteForeverButton.tap()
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
  await grimer.deleteForeverButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await grimer.filesOnDisk()).toEqual([kept])
})
