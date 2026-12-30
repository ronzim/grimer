import { expect, test } from './support/grimer'

// From the oldest: in this order they are neither sorted by name nor the other way round
const PHOTOS = ['photo 3.jpg', 'photo 10.jpg', 'photo 1.jpg', 'photo 4.jpg', 'photo 2.jpg']
const NEWEST_FIRST = PHOTOS.toReversed()

/** Keeps all the photos left, and returns their names in the order they are shown. */
async function keepAll(grimer, count = PHOTOS.length) {
  const shown = []
  for (let i = 0; i < count; i++) shown.push(await grimer.tapKeep())
  await expect(grimer.allDone).toBeVisible()
  return shown
}

test('the newest photo comes first, and the order is the same when the folder is opened again', async ({ grimer }) => {
  await grimer.open(PHOTOS)
  expect(await keepAll(grimer)).toEqual(NEWEST_FIRST)
  await grimer.reopen()
  expect(await keepAll(grimer)).toEqual(NEWEST_FIRST)
})

test('the oldest first: the choice stays after a reload, and the photo that is deleted is the one on screen', async ({ grimer, page }) => {
  await page.goto('')
  await grimer.addPhotos(PHOTOS)
  await expect(grimer.sortOrder).toHaveValue('newest')
  await grimer.sortOrder.selectOption('Oldest first')
  await grimer.openFolderButton.tap()
  expect(await keepAll(grimer)).toEqual(PHOTOS)

  await page.goto('')
  await expect(grimer.sortOrder).toHaveValue('oldest')
  await grimer.openFolderButton.tap()
  expect(await grimer.tapDelete()).toBe(PHOTOS[0])
  expect(await grimer.tapKeep()).toBe(PHOTOS[1])
  await grimer.reviewButton.tap()
  await grimer.moveToTrashButton.tap()
  await expect(grimer.photo).toHaveAttribute('alt', PHOTOS[2])
  expect(await grimer.filesOnDisk()).toEqual(PHOTOS.slice(1).sort())
})

test('at the end of a folder the order can be changed for the next one', async ({ grimer, page }) => {
  await grimer.open(PHOTOS)
  await expect(grimer.sortOrder).toBeHidden() // it does not change halfway
  await keepAll(grimer)
  await grimer.sortOrder.selectOption('Oldest first')
  await expect(grimer.allDone).toBeVisible()
  await grimer.openFolderButton.tap()
  expect(await keepAll(grimer)).toEqual(PHOTOS)

  await page.goto('')
  await expect(grimer.sortOrder).toHaveValue('oldest')
})

test('a photo whose date cannot be read is shown at the end', async ({ grimer, page }) => {
  await page.goto('')
  await grimer.addPhotos(PHOTOS)
  await page.evaluate((name) => {
    const { getFile } = FileSystemFileHandle.prototype
    FileSystemFileHandle.prototype.getFile = async function () {
      if (this.name !== name) return getFile.call(this)
      FileSystemFileHandle.prototype.getFile = getFile // only the first time
      throw new DOMException('', 'NotReadableError')
    }
  }, NEWEST_FIRST[0])
  await grimer.openFolderButton.tap()
  expect(await keepAll(grimer)).toEqual([...NEWEST_FIRST.slice(1), NEWEST_FIRST[0]])
})

test('when the browser denies the storage the order can be chosen all the same', async ({ grimer, page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('', 'SecurityError') }
  }))
  await grimer.open(PHOTOS)
  expect(await keepAll(grimer)).toEqual(NEWEST_FIRST)
  await grimer.sortOrder.selectOption('Oldest first')
  await grimer.openFolderButton.tap()
  expect(await keepAll(grimer)).toEqual(PHOTOS)
})
