import { describe, expect, it } from 'vitest'
import { describeSkipped, isVideo, scanDirectory, scanFolder } from './fileScanner'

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
  it.each([
    'jpg', 'jpeg', 'jfif', 'png', 'apng', 'gif', 'webp', 'avif', 'bmp', 'jxl', 'mpo',
    'mp4', 'm4v', 'mov', 'webm', 'mkv', '3gp', '3gpp', '3g2'
  ])('finds .%s files', async (ext) => {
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

describe('scanFolder', () => {
  const scan = async (names) => {
    const { files, skipped } = await scanFolder(folder('photos', names.map(file)))
    return { found: files.map((f) => f.name), skipped: Object.fromEntries(skipped) }
  }

  it('counts by extension what cannot be shown, whatever the case, and does not return it', async () => {
    expect(await scan(['1.HEIC', 'a.jpg', '2.heic', 'RAW_1.DNG', '3.Heic', 'b.MOV'])).toEqual({
      found: ['a.jpg', 'b.MOV'],
      skipped: { heic: 3, dng: 1 }
    })
  })

  it.each(['heic', 'heif', 'dng', 'tiff', 'jp2', 'cr2', 'nrw', 'avi', 'wmv', 'mpg'])('counts .%s files', async (extension) => {
    expect(await scan([`a.${extension}`])).toEqual({ found: [], skipped: { [extension]: 1 } })
  })

  it('does not count documents, hidden files and folders', async () => {
    const names = ['notes.txt', 'report.pdf', 'README', '.nomedia', '.trashed-1798-IMG_1.heic', '._IMG_2.HEIC', 'photo.heic.txt']
    expect(await scan(names)).toEqual({ found: [], skipped: {} })
    const { skipped } = await scanFolder(folder('photos', [folder('album.heic', [file('inside.heic')])]))
    expect(skipped.size).toBe(0)
  })
})

describe('describeSkipped', () => {
  it('starts from the most common type, then goes by name', () => {
    expect(describeSkipped(new Map([['dng', 2], ['heic', 10]]))).toBe('Skipped 12 files: 10 HEIC, 2 DNG')
    expect(describeSkipped(new Map([['tiff', 1], ['avi', 1]]))).toBe('Skipped 2 files: 1 AVI, 1 TIFF')
  })

  it('can be about one file, or none', () => {
    expect(describeSkipped(new Map([['heic', 1]]))).toBe('Skipped 1 file: 1 HEIC')
    expect(describeSkipped(new Map())).toBe('')
  })
})

describe('isVideo', () => {
  const VIDEOS = ['a.mp4', 'a.mov', 'a.webm', 'a.mkv', 'a.3gp', 'a.3gpp', 'IMG_1.MOV', 'photo.jpg.mp4']
  const PHOTOS = ['a.jpg', 'a.gif', 'a.avif', 'clip.mp4.jpg']

  it.each(VIDEOS)('without a type, %s is a video', (name) => {
    expect(isVideo({ name, type: '' })).toBe(true)
    expect(isVideo({ name })).toBe(true) // a handle
  })

  it.each(PHOTOS)('without a type, %s is not', (name) => {
    expect(isVideo({ name, type: '' })).toBe(false)
    expect(isVideo({ name })).toBe(false)
  })

  it('looks at the type first, when it tells', () => {
    expect(isVideo({ name: 'a.jpg', type: 'video/mp4' })).toBe(true)
    expect(isVideo({ name: 'a.mp4', type: 'image/jpeg' })).toBe(false)
    expect(isVideo({ name: 'a.mp4', type: 'application/octet-stream' })).toBe(true)
  })
})
