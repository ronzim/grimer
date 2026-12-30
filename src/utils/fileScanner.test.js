import { describe, expect, it } from 'vitest'
import { isVideo, scanDirectory } from './fileScanner'

const file = (name) => ({ kind: 'file', name })

const folder = (name, entries = []) => ({
  kind: 'directory',
  name,
  async *values() {
    yield* entries
  }
})

const scannedNames = async (entries) => (await scanDirectory(folder('photos', entries))).map((f) => f.name)

describe('scanDirectory', () => {
  it.each(['jpg', 'jpeg', 'png', 'gif', 'webp', 'mp4', 'mov', 'webm', 'mkv'])('finds .%s files', async (ext) => {
    expect(await scannedNames([file(`a.${ext}`)])).toEqual([`a.${ext}`])
  })

  it('ignores the case of the extension', async () => {
    expect(await scannedNames([file('IMG_1.JPG'), file('clip.Mp4')])).toEqual(['IMG_1.JPG', 'clip.Mp4'])
  })

  it('looks only at the last extension', async () => {
    expect(await scannedNames([file('trip.2026.jpg'), file('photo.jpg.txt')])).toEqual(['trip.2026.jpg'])
  })

  it('skips files that are not photos or videos', async () => {
    expect(await scannedNames([file('notes.txt'), file('report.pdf'), file('README'), file('.nomedia')])).toEqual([])
  })

  it('skips subfolders and what is inside them', async () => {
    const entries = [folder('old', [file('inside.jpg')]), folder('album.jpg'), file('outside.jpg')]
    expect(await scannedNames(entries)).toEqual(['outside.jpg'])
  })

  it('returns the original handles, in folder order', async () => {
    const entries = [file('b.jpg'), file('a.jpg')]
    const files = await scanDirectory(folder('photos', entries))
    expect(files).toHaveLength(2)
    expect(files[0]).toBe(entries[0])
    expect(files[1]).toBe(entries[1])
  })

  it('returns an empty list for an empty folder', async () => {
    expect(await scannedNames([])).toEqual([])
  })
})

describe('isVideo', () => {
  it.each(['a.mp4', 'a.mov', 'a.webm', 'a.mkv', 'VID_1.MP4', 'photo.jpg.mp4'])('%s is a video', (name) => {
    expect(isVideo(name)).toBe(true)
  })

  it.each(['a.jpg', 'a.gif', 'clip.mp4.jpg'])('%s is not', (name) => {
    expect(isVideo(name)).toBe(false)
  })
})
