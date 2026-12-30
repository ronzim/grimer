import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadSortOrder, readDetails, saveSortOrder, sortByDate } from './photoOrder'

const file = (name, readDate) => ({ name, getFile: async () => ({ size: 5, lastModified: await readDate() }) })

/** Names of the photos after sorting them. Each photo is [name, date]. */
const sortedNames = (photos, sortOrder) => {
  const files = photos.map(([name]) => ({ name }))
  const details = new Map(photos.flatMap(([, date], i) => date === undefined ? [] : [[files[i], { lastModified: date }]]))
  return sortByDate(files, details, sortOrder).map(({ name }) => name)
}

describe('sortByDate', () => {
  const photos = [['b.jpg', 200], ['d.jpg', 100], ['a.jpg', 400], ['c.jpg', 300]]

  it('puts the newest or the oldest first', () => {
    expect(sortedNames(photos, 'newest')).toEqual(['a.jpg', 'c.jpg', 'b.jpg', 'd.jpg'])
    expect(sortedNames(photos, 'oldest')).toEqual(['d.jpg', 'b.jpg', 'c.jpg', 'a.jpg'])
  })

  it.each(['newest', 'oldest'])('%s first: with the same date it follows the names, and their numbers', (sortOrder) => {
    const sameDate = ['photo 10.jpg', 'photo 2.jpg', 'Photo 1.jpg', 'IMG_9.jpg', 'IMG_10.jpg'].map((name) => [name, 100])
    expect(sortedNames(sameDate, sortOrder)).toEqual(['IMG_9.jpg', 'IMG_10.jpg', 'Photo 1.jpg', 'photo 2.jpg', 'photo 10.jpg'])
  })

  it.each(['newest', 'oldest'])('%s first: photos without a date are at the end, by name', (sortOrder) => {
    const names = sortedNames([['z 10.jpg'], ['b.jpg', 200], ['z 2.jpg'], ['epoch.jpg', 0]], sortOrder)
    expect(names.slice(0, 2).sort()).toEqual(['b.jpg', 'epoch.jpg'])
    expect(names.slice(2)).toEqual(['z 2.jpg', 'z 10.jpg'])
  })

  it.each(['newest', 'oldest'])('%s first: the order does not depend on the one of the folder', (sortOrder) => {
    // The last ones are the same for a natural sort, which ignores leading zeros
    const all = [...photos, ['e.jpg', 100], ['no date.jpg'], ['1.jpg', 100], ['01.jpg', 100], ['001.jpg', 100]]
    expect(sortedNames(all.toReversed(), sortOrder)).toEqual(sortedNames(all, sortOrder))
  })

  it('returns the same handles in a new list', () => {
    const files = [{ name: 'a.jpg' }, { name: 'b.jpg' }]
    const sorted = sortByDate(files, new Map([[files[0], { lastModified: 1 }], [files[1], { lastModified: 2 }]]), 'newest')
    expect(sorted[0]).toBe(files[1])
    expect(sorted[1]).toBe(files[0])
    expect(files.map(({ name }) => name)).toEqual(['a.jpg', 'b.jpg'])
  })

  it('returns an empty list for an empty folder', () => {
    expect(sortByDate([], new Map(), 'newest')).toEqual([])
  })
})

describe('readDetails', () => {
  afterEach(() => vi.restoreAllMocks())

  it('reads name, size and date of every file, many at a time but not all together', async () => {
    let reading = 0
    let most = 0
    const files = Array.from({ length: 230 }, (_, i) => file(`${i}.jpg`, async () => {
      most = Math.max(most, ++reading)
      await new Promise((resolve) => setTimeout(resolve))
      reading--
      return i
    }))
    const details = await readDetails(files)
    expect(files.map((f) => details.get(f))).toEqual(files.map((_, i) => ({ name: `${i}.jpg`, size: 5, lastModified: i })))
    expect(most).toBeGreaterThan(1)
    expect(most).toBeLessThan(files.length)
  })

  it('goes on when a file cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const files = [file('a.jpg', async () => 1), file('gone.jpg', () => Promise.reject(new Error('NotFoundError'))), file('b.jpg', async () => 2)]
    const details = await readDetails(files)
    expect([...details.keys()].map(({ name }) => name).sort()).toEqual(['a.jpg', 'b.jpg'])
  })

  it('has nothing to read in an empty folder', async () => {
    expect((await readDetails([])).size).toBe(0)
  })
})

describe('the saved order', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const stubStorage = (items = new Map()) => vi.stubGlobal('localStorage', {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value)
  })

  it('is the newest first until another one is saved', () => {
    stubStorage()
    expect(loadSortOrder()).toBe('newest')
    saveSortOrder('oldest')
    expect(loadSortOrder()).toBe('oldest')
    saveSortOrder('newest')
    expect(loadSortOrder()).toBe('newest')
  })

  it('is the newest first when the saved value makes no sense', () => {
    stubStorage({ get: () => 'biggest' })
    expect(loadSortOrder()).toBe('newest')
  })
})
