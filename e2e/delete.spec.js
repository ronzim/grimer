import { expect, pick, test } from './support/grimer'

test('the folder is opened with the permission to delete', async ({ grimer, page }) => {
  await grimer.open(['1.jpg'])
  expect(await page.evaluate(() => window.pickerOptions)).toEqual({ mode: 'readwrite' })
})

test('swipe, review and move to trash: only the photos swiped right leave the folder', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg', 'notes.txt'])
  const all = await grimer.contentOnDisk()

  const removed = [await grimer.swipeRight()]
  const kept = [await grimer.swipeLeft()]
  removed.push(await grimer.swipeRight())
  kept.push(await grimer.swipeLeft())

  expect(await grimer.reviewNames()).toEqual(removed)
  expect(await grimer.contentOnDisk()).toEqual(all)

  await grimer.moveToTrashButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(grimer.dialogs).toEqual(['Moved 2 files to trash.'])
  expect(await grimer.contentOnDisk()).toEqual(pick(all, [...kept, 'notes.txt']))
  expect(await grimer.trashOnDisk()).toEqual(pick(all, removed))
})

test('a photo restored in the review is not moved', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  const restored = await grimer.tapDelete()
  const removed = await grimer.tapDelete()
  const kept = await grimer.tapKeep()

  await grimer.restoreButton(restored).tap()
  expect(await grimer.reviewNames()).toEqual([removed])

  await grimer.moveToTrashButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await grimer.filesOnDisk()).toEqual([restored, kept].sort())
})

test('a file that cannot be moved stays in the review and can be retried', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
  const locked = await grimer.tapDelete()
  const removed = await grimer.tapDelete()
  const next = await grimer.photoName()
  const free = await grimer.lockFile(locked)
  const others = (await grimer.filesOnDisk()).filter((name) => ![locked, removed].includes(name))

  await grimer.reviewButton.tap()
  await grimer.moveToTrashButton.tap()
  await expect(grimer.reviewItems).toHaveCount(1)
  expect(await grimer.reviewNames()).toEqual([locked])
  expect(grimer.dialogs.at(-1)).toBe('Moved 1 files to trash. Failed: 1')
  expect(await grimer.filesOnDisk()).toEqual([locked, ...others].sort())
  expect(Object.keys(await grimer.trashOnDisk())).toEqual([removed])

  await grimer.backButton.tap()
  await expect(grimer.photo).toHaveAttribute('alt', next)

  await free()
  await grimer.reviewButton.tap()
  await grimer.moveToTrashButton.tap()
  await expect(grimer.photo).toHaveAttribute('alt', next)
  expect(await grimer.filesOnDisk()).toEqual(others)
  expect(Object.keys(await grimer.trashOnDisk())).toEqual([locked, removed].sort())
})
