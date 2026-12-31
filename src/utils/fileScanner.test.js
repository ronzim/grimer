import { describe, expect, it, vi } from 'vitest'
import { describeSkipped, isVideo, scanFolder } from './fileScanner'

const file = (name) => ({ kind: 'file', name })

const folder = (name, entries = []) => ({
  kind: 'directory',
  name,
  async *values() {
    yield* entries
  }
})

const scannedPaths = async (entries, options) => (await scanFolder(folder('photos', entries), options)).files.map((f) => f.path)

describe('scanFolder', () => {
  it.each([
    'jpg', 'jpeg', 'jfif', 'png', 'apng', 'gif', 'webp', 'avif', 'bmp', 'jxl', 'mpo',
    'mp4', 'm4v', 'mov', 'webm', 'mkv', '3gp', '3gpp', '3g2'
  ])('finds .%s files', async (ext) => {
    expect(await scannedPaths([file(`a.${ext}`)])).toEqual([`a.${ext}`])
  })

  it('ignores the case of the extension', async () => {
    expect(await scannedPaths([file('IMG_1.JPG'), file('clip.Mp4')])).toEqual(['IMG_1.JPG', 'clip.Mp4'])
  })

  it('looks only at the last extension', async () => {
    expect(await scannedPaths([file('trip.2026.jpg'), file('photo.jpg.txt')])).toEqual(['trip.2026.jpg'])
  })

  it('skips files that are not photos or videos', async () => {
    expect(await scannedPaths([file('notes.txt'), file('report.pdf'), file('README'), file('.nomedia')])).toEqual([])
  })

  it('skips subfolders and what is inside them, and says that there are some', async () => {
    const entries = [folder('old', [file('inside.jpg')]), folder('album.jpg'), file('outside.jpg')]
    const { files, hasOtherFolders } = await scanFolder(folder('photos', entries))
    expect(files.map((f) => f.path)).toEqual(['outside.jpg'])
    expect(hasOtherFolders).toBe(true)
  })

  it('returns the files with their place, in folder order', async () => {
    const entries = [file('b.jpg'), file('a.jpg')]
    const root = folder('photos', entries)
    const { files, hasOtherFolders } = await scanFolder(root)
    expect(files).toHaveLength(2)
    for (const [i, name] of ['b.jpg', 'a.jpg'].entries()) {
      expect(files[i]).toMatchObject({ path: name, folder: '', name })
      expect(files[i].handle).toBe(entries[i])
      expect(files[i].parent).toBe(root)
    }
    expect(hasOtherFolders).toBe(false)
  })

  it('returns an empty list for an empty folder', async () => {
    expect(await scannedPaths([])).toEqual([])
  })
})

describe('scanFolder with the subfolders', () => {
  const withSubfolders = true
  const broken = (name, entries = []) => ({
    ...folder(name),
    async *values() {
      yield* entries
      throw new Error('NotReadableError')
    }
  })

  it('finds the files at every level, each one with its path', async () => {
    const rome = folder('Rome', [file('a.jpg')])
    const entries = [folder('Trips', [file('a.jpg'), rome, file('b.mp4')]), file('a.jpg'), folder('Empty')]
    const { files, unreadable, hasOtherFolders } = await scanFolder(folder('photos', entries), { withSubfolders })
    expect(files.map((f) => f.path).sort()).toEqual(['Trips/Rome/a.jpg', 'Trips/a.jpg', 'Trips/b.mp4', 'a.jpg'])
    const deepest = files.find((f) => f.path === 'Trips/Rome/a.jpg')
    expect(deepest).toMatchObject({ folder: 'Trips/Rome', name: 'a.jpg' })
    expect(deepest.parent).toBe(rome)
    expect(unreadable).toEqual([])
    expect(hasOtherFolders).toBe(false)
  })

  it('leaves alone hidden folders and every trash, at every level', async () => {
    const hidden = [folder('.thumbnails', [file('1.jpg')]), folder('_Grimer trash', [file('2.jpg'), folder('Trips', [file('3.jpg')])])]
    expect(await scannedPaths([...hidden, folder('A', [...hidden, folder('B', [...hidden, file('4.jpg')])])], { withSubfolders })).toEqual(['A/B/4.jpg'])
    expect((await scanFolder(folder('photos', hidden))).hasOtherFolders).toBe(false)
  })

  it('counts what cannot be shown in all of them', async () => {
    const { skipped } = await scanFolder(folder('photos', [file('1.heic'), folder('A', [file('2.heic'), folder('B', [file('3.dng')])])]), { withSubfolders })
    expect(Object.fromEntries(skipped)).toEqual({ heic: 2, dng: 1 })
  })

  it('goes on when a subfolder cannot be read, and tells which one', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const entries = [folder('A', [broken('B', [file('1.jpg')]), folder('C', [file('2.jpg')])]), broken('D'), file('3.jpg')]
    const { files, unreadable } = await scanFolder(folder('photos', entries), { withSubfolders })
    expect(files.map((f) => f.path).sort()).toEqual(['3.jpg', 'A/B/1.jpg', 'A/C/2.jpg'])
    expect(unreadable).toEqual(['A/B', 'D'])
    vi.restoreAllMocks()
  })

  it('rejects when it is the folder itself that cannot be read', async () => {
    await expect(scanFolder(broken('photos', [file('1.jpg')]), { withSubfolders })).rejects.toThrow('NotReadableError')
  })
})

describe('scanFolder, about the files that cannot be shown', () => {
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
  const describeScan = ({ files = [{}], skipped = {}, unreadable = [], hasOtherFolders = false }) =>
    describeSkipped({ files, skipped: new Map(Object.entries(skipped)), unreadable, hasOtherFolders })

  it('starts from the most common type, then goes by name', () => {
    expect(describeScan({ skipped: { dng: 2, heic: 10 } })).toBe('Skipped 12 files: 10 HEIC, 2 DNG')
    expect(describeScan({ skipped: { tiff: 1, avi: 1 } })).toBe('Skipped 2 files: 1 AVI, 1 TIFF')
  })

  it('can be about one file, or none', () => {
    expect(describeScan({ skipped: { heic: 1 } })).toBe('Skipped 1 file: 1 HEIC')
    expect(describeScan({})).toBe('')
  })

  it('tells which folders cannot be read, but not all of them if they are many', () => {
    expect(describeScan({ unreadable: ['A/B'], skipped: { heic: 1 } })).toBe('Skipped 1 folder that cannot be read: A/B. Skipped 1 file: 1 HEIC')
    expect(describeScan({ unreadable: ['A', 'B', 'C'] })).toBe('Skipped 3 folders that cannot be read: A, B, C')
    expect(describeScan({ unreadable: ['A', 'B', 'C', 'D'] })).toBe('Skipped 4 folders that cannot be read: A, B, C...')
  })

  it('suggests to include the subfolders only if there are some and there is nothing else to show', () => {
    const hint = 'To look in its subfolders too, turn on "Include subfolders"'
    expect(describeScan({ files: [], hasOtherFolders: true })).toBe(hint)
    expect(describeScan({ files: [], hasOtherFolders: true, skipped: { heic: 1 } })).toBe(`Skipped 1 file: 1 HEIC. ${hint}`)
    expect(describeScan({ hasOtherFolders: true })).toBe('')
    expect(describeScan({ files: [] })).toBe('')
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
