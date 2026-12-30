import { expect, test } from './support/grimer'

test('the folder is opened with the permission to delete', async ({ grimer, page }) => {
  await grimer.open(['1.jpg'])
  expect(await page.evaluate(() => window.pickerOptions)).toEqual({ mode: 'readwrite' })
})

test('swipe, review and delete: only the photos swiped right leave the disk', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg', 'notes.txt'])
  const all = await grimer.filesOnDisk()

  const removed = [await grimer.swipeRight()]
  const kept = [await grimer.swipeLeft()]
  removed.push(await grimer.swipeRight())
  kept.push(await grimer.swipeLeft())

  expect(await grimer.reviewNames()).toEqual(removed)
  expect(await grimer.filesOnDisk()).toEqual(all)

  grimer.acceptDialogs = false
  await grimer.deleteForeverButton.tap()
  expect(grimer.dialogs).toEqual([expect.stringContaining('delete 2 items')])
  expect(await grimer.reviewNames()).toEqual(removed)
  expect(await grimer.filesOnDisk()).toEqual(all)

  grimer.acceptDialogs = true
  await grimer.deleteForeverButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(grimer.dialogs.at(-1)).toBe('Deleted 2 files.')
  expect(await grimer.filesOnDisk()).toEqual([...kept, 'notes.txt'].sort())
})

test('a restored photo is not deleted', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  const restored = await grimer.tapDelete()
  const removed = await grimer.tapDelete()
  const kept = await grimer.tapKeep()

  await grimer.restoreButton(restored).tap()
  expect(await grimer.reviewNames()).toEqual([removed])

  await grimer.deleteForeverButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await grimer.filesOnDisk()).toEqual([restored, kept].sort())
})

test('a photo restored while the others are being deleted is not deleted', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  const removed = await grimer.tapDelete()
  const restored = await grimer.tapDelete()
  const next = await grimer.photoName()
  const release = await grimer.hold('remove', removed)

  await grimer.reviewButton.tap()
  await grimer.deleteForeverButton.tap()
  await grimer.restoreButton(restored).tap()
  expect(await grimer.reviewNames()).toEqual([removed])
  await release()
  await expect(grimer.photo).toHaveAttribute('alt', next)
  expect(grimer.dialogs.at(-1)).toBe('Deleted 1 files.')
  expect(await grimer.filesOnDisk()).toEqual([restored, next].sort())
})

test('a file that cannot be deleted stays in the review and can be retried', async ({ grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
  const locked = await grimer.tapDelete()
  const removed = await grimer.tapDelete()
  const next = await grimer.photoName()
  const free = await grimer.lockFile(locked)
  const others = (await grimer.filesOnDisk()).filter((name) => ![locked, removed].includes(name))

  await grimer.reviewButton.tap()
  await grimer.deleteForeverButton.tap()
  await expect(grimer.reviewItems).toHaveCount(1)
  expect(await grimer.reviewNames()).toEqual([locked])
  expect(grimer.dialogs.at(-1)).toBe('Deleted 1 files. Failed: 1')
  expect(await grimer.filesOnDisk()).toEqual([locked, ...others].sort())

  await grimer.backButton.tap()
  await expect(grimer.photo).toHaveAttribute('alt', next)

  await free()
  await grimer.reviewButton.tap()
  await grimer.deleteForeverButton.tap()
  await expect(grimer.photo).toHaveAttribute('alt', next)
  expect(await grimer.filesOnDisk()).toEqual(others)
})
