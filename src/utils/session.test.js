import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyChoices, loadSession, pendingSaves, saveSession } from './session'

/** What is in the folder now. Each photo is [name, size, date], or only [name] when it cannot be read. */
const folderWith = (...photos) => {
  const files = photos.map(([name]) => ({ name }))
  const details = new Map(photos.flatMap(([name, size, lastModified], i) =>
    size === undefined ? [] : [[files[i], { name, size, lastModified }]]))
  return { files, details }
}

/** The result of applyChoices(), with the names in place of the handles. */
const apply = (judged, { files, details }) => {
  const result = applyChoices(judged, files, details)
  const names = (list) => list.map(({ name }) => name)
  return {
    judged: names(result.files.slice(0, result.judgedCount)),
    toJudge: names(result.files.slice(result.judgedCount)),
    marked: names(result.marked)
  }
}

describe('applyChoices', () => {
  const kept = { name: 'kept.jpg', size: 10, lastModified: 100, isMarked: false }
  const marked = { name: 'marked.jpg', size: 20, lastModified: 200, isMarked: true }

  it('puts the judged photos first, in the order they were judged, and leaves the others as they are', () => {
    const folder = folderWith(['z.jpg', 1, 1], ['marked.jpg', 20, 200], ['a.jpg', 2, 2], ['kept.jpg', 10, 100])
    expect(apply([kept, marked], folder))
      .toEqual({ judged: ['kept.jpg', 'marked.jpg'], toJudge: ['z.jpg', 'a.jpg'], marked: ['marked.jpg'] })
  })

  it.each([
    ['the size', ['marked.jpg', 21, 200]],
    ['the date', ['marked.jpg', 20, 201]],
    ['the name', ['Marked.jpg', 20, 200]],
    ['nothing, but it cannot be read', ['marked.jpg']]
  ])('a photo is to be judged again when what changes is %s', (_, photo) => {
    expect(apply([kept, marked], folderWith(photo, ['kept.jpg', 10, 100])))
      .toEqual({ judged: ['kept.jpg'], toJudge: [photo[0]], marked: [] })
  })

  it('forgets the photos that are gone', () => {
    expect(apply([kept, marked], folderWith(['new.jpg', 1, 1]))).toEqual({ judged: [], toJudge: ['new.jpg'], marked: [] })
    expect(apply([kept, marked], folderWith())).toEqual({ judged: [], toJudge: [], marked: [] })
  })

  it('without choices it starts from the first photo', () => {
    expect(apply([], folderWith(['b.jpg', 1, 1], ['a.jpg', 1, 1]))).toEqual({ judged: [], toJudge: ['b.jpg', 'a.jpg'], marked: [] })
  })
})

describe('without IndexedDB, as here', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('there is no session, and nothing fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await loadSession()).toBeNull()
    await saveSession({ folder: {}, sortOrder: 'newest', judged: [] })
    await saveSession(null)
    expect(pendingSaves.value).toBe(0)
  })
  it('when the browser never answers a save gives up: thousands of them must not pile up in memory', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.useFakeTimers()
    vi.stubGlobal('indexedDB', { open: () => ({}) })
    saveSession({ folder: {}, sortOrder: 'newest', judged: [] })
    expect(pendingSaves.value).toBe(1)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(pendingSaves.value).toBe(0)
  })
})
