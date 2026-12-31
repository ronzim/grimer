import { beforeEach, describe, expect, it, vi } from 'vitest'
import { placeFile } from './placedFile'
import {
  createMover, createTreeMover, freeName, GoneError, listTrash, nameKey, openTrash, readStamps, removeEmptySubfolders, sameContent, totalSize
} from './trash'

const error = (name) => Object.assign(new Error(name), { name })

/**
 * A folder in memory. In its contents an object is a subfolder. As in Chromium, move() overwrites without asking, a missing
 * file is a NotFoundError, and a folder that is not empty can be removed only with { recursive: true }.
 */
class FakeFolder {
  kind = 'directory'

  constructor(contents = {}, name = '') {
    this.name = name
    const entries = Object.entries(contents)
    const isFile = ([, content]) => typeof content === 'string'
    this.files = new Map(entries.filter(isFile).map(([name, text]) => [name, new Blob([text])]))
    this.folders = new Map(entries.filter((entry) => !isFile(entry)).map(([name, inside]) => [name, new FakeFolder(inside, name)]))
  }

  async *keys() {
    if (this.isGone) throw error('NotFoundError')
    yield* [...this.files.keys(), ...this.folders.keys()]
  }

  async *values() {
    for (const name of this.files.keys()) yield new FakeHandle(this, name)
    yield* this.folders.values()
  }

  async getFileHandle(name, { create = false } = {}) {
    if (this.folders.has(name)) throw error('TypeMismatchError')
    if (!this.files.has(name)) {
      if (!create) throw error('NotFoundError')
      this.files.set(name, new Blob([]))
    }
    return new FakeHandle(this, name)
  }

  async getDirectoryHandle(name, { create = false } = {}) {
    if (this.files.has(name)) throw error('TypeMismatchError')
    if (this.isGone || !this.folders.has(name)) {
      if (this.isGone || !create) throw error('NotFoundError')
      this.folders.set(name, new FakeFolder({}, name))
    }
    return this.folders.get(name)
  }

  async removeEntry(name, { recursive = false } = {}) {
    const folder = this.folders.get(name)
    if (folder && !recursive && folder.files.size + folder.folders.size > 0) throw error('InvalidModificationError')
    if (!this.files.delete(name) && !this.folders.delete(name)) throw error('NotFoundError')
  }

  async contents() {
    return Object.fromEntries(await Promise.all([
      ...[...this.files].map(async ([name, blob]) => [name, await blob.text()]),
      ...[...this.folders].map(async ([name, folder]) => [name, await folder.contents()])
    ]))
  }
}

class FakeHandle {
  kind = 'file'

  constructor(folder, name) {
    this.folder = folder
    this.name = name
  }

  async getFile() {
    if (!this.folder.files.has(this.name)) throw error('NotFoundError')
    return this.folder.files.get(this.name)
  }

  async createWritable() {
    const { folder, name } = this
    const chunks = []
    return new WritableStream({
      write: (chunk) => { chunks.push(chunk) },
      close: () => { folder.files.set(name, new Blob(chunks)) }
    })
  }

  async remove() {
    if (!this.folder.files.delete(this.name)) throw error('NotFoundError')
  }

  async move(folder, name) {
    folder.files.set(name, await this.getFile())
    this.folder.files.delete(this.name)
    Object.assign(this, { folder, name })
  }
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  return () => vi.restoreAllMocks()
})

describe('freeName', () => {
  it.each([
    ['photo.jpg', [], 'photo.jpg'],
    ['photo.jpg', ['photo.jpg'], 'photo (1).jpg'],
    ['photo.jpg', ['photo.jpg', 'photo (1).jpg'], 'photo (2).jpg'],
    ['photo (1).jpg', ['photo (1).jpg'], 'photo (1) (1).jpg'],
    ['trip.2026.jpg', ['trip.2026.jpg'], 'trip.2026 (1).jpg'],
    ['photo', ['photo'], 'photo (1)'],
    ['.jpg', ['.jpg'], '.jpg (1)'],
    ['photo.JPG', ['PHOTO.jpg'], 'photo (1).JPG'],
    ['caffe\u0300.jpg', ['caff\u00e8.jpg'], 'caffe\u0300 (1).jpg']
  ])('%s with %j in use becomes %s', (name, taken, expected) => {
    expect(freeName(name, new Set(taken.map(nameKey)))).toBe(expected)
  })
})

describe('sameContent', () => {
  const MB = 1024 * 1024
  const bytes = (size, change = {}) => new Blob([Object.assign(new Uint8Array(size), change)])

  it('tells equal files from different ones', async () => {
    expect(await sameContent(bytes(10), bytes(10))).toBe(true)
    expect(await sameContent(bytes(0), bytes(0))).toBe(true)
    expect(await sameContent(bytes(10), bytes(11))).toBe(false)
    expect(await sameContent(bytes(10), bytes(10, { 0: 1 }))).toBe(false)
  })

  it('looks at the whole file, a piece at a time', async () => {
    const size = 9 * MB + 5
    const original = bytes(size)
    const slice = vi.spyOn(original, 'slice')
    expect(await sameContent(original, bytes(size))).toBe(true)
    expect(slice.mock.calls.length).toBeGreaterThan(1)
    for (const [start, end] of slice.mock.calls) expect(end - start).toBeLessThanOrEqual(4 * MB)
    expect(await sameContent(original, bytes(size, { [size - 1]: 1 }))).toBe(false)
    expect(await sameContent(original, bytes(size, { [4 * MB]: 1 }))).toBe(false)
  })
})

describe('createMover', () => {
  let from, to, handle

  beforeEach(async () => {
    from = new FakeFolder({ 'a.jpg': 'A', 'b.jpg': 'B' })
    to = new FakeFolder({ 'z.jpg': 'Z' })
    handle = await from.getFileHandle('a.jpg')
  })

  const expectMoved = async (moved, name = 'a.jpg') => {
    expect(moved.folder).toBe(to)
    expect(moved.name).toBe(name)
    expect(await from.contents()).toEqual({ 'b.jpg': 'B' })
    expect(await to.contents()).toEqual({ 'z.jpg': 'Z', [name]: 'A' })
  }

  const expectUntouched = async () => {
    expect(await from.contents()).toEqual({ 'a.jpg': 'A', 'b.jpg': 'B' })
    expect(await to.contents()).toEqual({ 'z.jpg': 'Z' })
  }

  for (const way of ['move()', 'a copy']) {
    describe(`with ${way}`, () => {
      const handleOf = async (folder, name) => {
        const handle = await folder.getFileHandle(name)
        if (way === 'a copy') handle.move = undefined
        return handle
      }

      it('moves the file and returns its new handle', async () => {
        await expectMoved(await (await createMover(to))(await handleOf(from, 'a.jpg')))
      })

      it('tells when the file was already gone, and leaves nothing behind', async () => {
        const gone = await handleOf(from, 'a.jpg')
        from.files.delete('a.jpg')
        await expect((await createMover(to))(gone)).rejects.toThrow(GoneError)
        expect(await to.contents()).toEqual({ 'z.jpg': 'Z' })
      })

      it('never overwrites', async () => {
        to = new FakeFolder({ 'A.JPG': 'old' })
        const move = await createMover(to)
        to.files.set('a (1).jpg', new Blob(['new'])) // after the folder was read
        await move(await handleOf(from, 'a.jpg'))
        await move(await handleOf(new FakeFolder({ 'a.jpg': 'again' }), 'a.jpg'))
        expect(await to.contents()).toEqual({ 'A.JPG': 'old', 'a (1).jpg': 'new', 'a (2).jpg': 'A', 'a (3).jpg': 'again' })
      })
    })
  }

  it('copies when move() fails and the original is still there', async () => {
    handle.move = () => Promise.reject(error('InvalidModificationError'))
    await expectMoved(await (await createMover(to))(handle))
  })

  it('does not write over what a failed move() left behind', async () => {
    handle.move = async (folder, name) => {
      folder.files.set(name, new Blob(['par']))
      throw error('AbortError')
    }
    await (await createMover(to))(handle)
    expect(await from.contents()).toEqual({ 'b.jpg': 'B' })
    expect(await to.contents()).toEqual({ 'z.jpg': 'Z', 'a.jpg': 'par', 'a (1).jpg': 'A' })
  })

  it('accepts a move() that fails after moving the file', async () => {
    handle.move = async (folder, name) => {
      await FakeHandle.prototype.move.call(await from.getFileHandle('a.jpg'), folder, name)
      throw error('AbortError')
    }
    await expectMoved(await (await createMover(to))(handle))
  })

  it.each([
    ['works', () => {}],
    ['fails', () => { throw error('AbortError') }]
  ])('does not take the file for already gone when it is nowhere after a move() that %s', async (_, end) => {
    handle.move = async () => {
      from.files.delete('a.jpg')
      end()
    }
    const failure = await (await createMover(to))(handle).catch((err) => err)
    expect(failure.message).toBe('a.jpg not found after moving it')
    expect(failure).not.toBeInstanceOf(GoneError)
  })

  describe('when the copy goes wrong', () => {
    const { createWritable, getFile } = FakeHandle.prototype

    beforeEach(() => { handle.move = undefined })

    it.each([
      ['cannot be written', async () => { throw error('NoModificationAllowedError') }],
      ['is interrupted', async () => new WritableStream({ write: () => { throw error('QuotaExceededError') } })],
      ['has another size', async function () {
        const writer = await createWritable.call(this)
        return new WritableStream({ close: () => writer.close() })
      }],
      ['has other bytes', async function () {
        const { folder, name } = this
        return new WritableStream({ close: () => { folder.files.set(name, new Blob(['X'])) } })
      }]
    ])('it %s: the original stays and the copy is removed', async (_, broken) => {
      vi.spyOn(FakeHandle.prototype, 'createWritable').mockImplementation(broken)
      await expect((await createMover(to))(handle)).rejects.toThrow()
      await expectUntouched()
    })

    it('another app creates a file with that name in the meantime: both stay', async () => {
      const { getFileHandle } = to
      to.getFileHandle = function (name, options) {
        if (options?.create) this.files.set(name, new Blob(['new']))
        return getFileHandle.call(this, name, options)
      }
      await expect((await createMover(to))(handle)).rejects.toThrow('already in use')
      expect(await from.contents()).toEqual({ 'a.jpg': 'A', 'b.jpg': 'B' })
      expect(await to.contents()).toEqual({ 'z.jpg': 'Z', 'a.jpg': 'new' })
    })

    it('the original cannot be removed: it stays and the copy is removed', async () => {
      handle.remove = () => Promise.reject(error('NoModificationAllowedError'))
      await expect((await createMover(to))(handle)).rejects.toThrow('NoModificationAllowedError')
      await expectUntouched()
    })

    it.each([
      ['size', new File(['new'], 'a.jpg', { lastModified: 1 })],
      ['date', new File(['N'], 'a.jpg', { lastModified: 2 })]
    ])('the original changes after it was copied (other %s): it stays and the copy is removed', async (_, changed) => {
      const original = new File(['A'], 'a.jpg', { lastModified: 1 })
      original.slice = (...args) => { // called by the comparison
        from.files.set('a.jpg', changed)
        return Blob.prototype.slice.apply(original, args)
      }
      from.files.set('a.jpg', original)
      await expect((await createMover(to))(handle)).rejects.toThrow('has changed')
      expect(from.files.get('a.jpg')).toBe(changed)
      expect(await to.contents()).toEqual({ 'z.jpg': 'Z' })
    })

    it('the copy is removed even where handles have no remove()', async () => {
      const { getFileHandle } = to
      to.getFileHandle = async function (...args) {
        return Object.assign(await getFileHandle.apply(this, args), {
          remove: undefined,
          createWritable: () => Promise.reject(error('QuotaExceededError'))
        })
      }
      await expect((await createMover(to))(handle)).rejects.toThrow('QuotaExceededError')
      await expectUntouched()
    })

    it('the original is gone although its removal failed: the verified copy is kept', async () => {
      handle.remove = async () => {
        from.files.delete('a.jpg')
        throw error('AbortError')
      }
      await expectMoved(await (await createMover(to))(handle))
    })

    it.each(['AbortError', 'NotFoundError'])('the original disappears while it is copied (%s): the copy is kept, but it is a failure', async (name) => {
      vi.spyOn(FakeHandle.prototype, 'createWritable').mockImplementation(async function () {
        from.files.delete('a.jpg')
        this.folder.files.set(this.name, new Blob(['par']))
        throw error(name)
      })
      const failure = await (await createMover(to))(handle).catch((err) => err)
      expect(failure).toMatchObject({ name })
      expect(failure).not.toBeInstanceOf(GoneError)
      expect(await to.contents()).toEqual({ 'z.jpg': 'Z', 'a.jpg': 'par' })
    })

    it('it is unclear whether the original is still there: the copy is kept, but it is a failure', async () => {
      handle.remove = () => {
        handle.getFile = () => Promise.reject(error('NotAllowedError'))
        return Promise.reject(error('NotAllowedError'))
      }
      await expect((await createMover(to))(handle)).rejects.toThrow('NotAllowedError')
      expect(await getFile.call(handle)).toBeInstanceOf(Blob)
      expect(await to.contents()).toEqual({ 'z.jpg': 'Z', 'a.jpg': 'A' })
    })
  })
})

describe('createTreeMover', () => {
  /** The files at these paths, as when the folder is listed. */
  const filesAt = (root, ...paths) => Promise.all(paths.map(async (path) => {
    const names = path.split('/')
    const name = names.pop()
    let parent = root
    for (const folder of names) parent = await parent.getDirectoryHandle(folder)
    return placeFile(await parent.getFileHandle(name), parent, names.join('/'))
  }))

  it('moves each file in the subfolder with the same path, created if it is not there', async () => {
    const from = new FakeFolder({ 'a.jpg': '1', Trips: { 'a.jpg': '2', Rome: { 'a.jpg': '3' } }, Home: { 'a.jpg': '4', 'b.jpg': '5' } })
    const to = new FakeFolder({ Home: { 'a.jpg': 'old' } })
    const move = createTreeMover(to)
    const moved = []
    for (const file of await filesAt(from, 'a.jpg', 'Trips/Rome/a.jpg', 'Home/a.jpg', 'Trips/a.jpg')) moved.push(await move(file))
    expect(moved.map((file) => file.path)).toEqual(['a.jpg', 'Trips/Rome/a.jpg', 'Home/a (1).jpg', 'Trips/a.jpg'])
    expect(await to.contents()).toEqual({ 'a.jpg': '1', Trips: { 'a.jpg': '2', Rome: { 'a.jpg': '3' } }, Home: { 'a.jpg': 'old', 'a (1).jpg': '4' } })
    expect(await from.contents()).toEqual({ Trips: { Rome: {} }, Home: { 'b.jpg': '5' } })
    for (const { parent, name, handle } of moved) expect(await parent.getFileHandle(name)).toEqual(handle)
  })

  it('leaves the file in its place when there is a file with the name of its folder', async () => {
    const from = new FakeFolder({ 'album.jpg': { 'a.jpg': 'A', Rome: { 'b.jpg': 'B' } } })
    const to = new FakeFolder({ 'album.jpg': 'a photo' })
    const move = createTreeMover(to)
    for (const file of await filesAt(from, 'album.jpg/a.jpg', 'album.jpg/Rome/b.jpg')) await expect(move(file)).rejects.toThrow('TypeMismatchError')
    expect(await from.contents()).toEqual({ 'album.jpg': { 'a.jpg': 'A', Rome: { 'b.jpg': 'B' } } })
    expect(await to.contents()).toEqual({ 'album.jpg': 'a photo' })
  })

  it('leaves the file in its place when the disk gives another name to the new folder', async () => {
    const from = new FakeFolder({ trips: { 'a.jpg': 'A' } })
    const to = new FakeFolder({ Trips: { 'a.jpg': 'old' } })
    const { getDirectoryHandle } = to
    to.getDirectoryHandle = function (name, options) { // what Android does
      return getDirectoryHandle.call(this, options?.create ? `${name} (1)` : name, options)
    }
    const [file] = await filesAt(from, 'trips/a.jpg')
    await expect(createTreeMover(to)(file)).rejects.toThrow('The folder trips cannot be created')
    expect(await from.contents()).toEqual({ trips: { 'a.jpg': 'A' } })
    expect(await to.contents()).toEqual({ Trips: { 'a.jpg': 'old' }, 'trips (1)': {} })
  })

  it('uses the folder that is there when the disk takes the two names for the same one', async () => {
    const from = new FakeFolder({ trips: { 'a.jpg': 'A' } })
    const to = new FakeFolder({ Trips: { 'a.jpg': 'old' } })
    const { getDirectoryHandle } = to
    to.getDirectoryHandle = function (name, options) {
      return getDirectoryHandle.call(this, name === 'trips' ? 'Trips' : name, options)
    }
    const [file] = await filesAt(from, 'trips/a.jpg')
    await createTreeMover(to)(file)
    expect(await to.contents()).toEqual({ Trips: { 'a.jpg': 'old', 'a (1).jpg': 'A' } })
  })

  it('does not create the folder of a file that is no longer there', async () => {
    const from = new FakeFolder({ Trips: { 'a.jpg': 'A', 'b.jpg': 'B' } })
    const to = new FakeFolder()
    const move = createTreeMover(to)
    const [gone, file] = await filesAt(from, 'Trips/a.jpg', 'Trips/b.jpg')
    from.folders.get('Trips').files.delete('a.jpg')
    await expect(move(gone)).rejects.toThrow(GoneError)
    expect(await to.contents()).toEqual({})
    await move(file)
    expect(await to.contents()).toEqual({ Trips: { 'b.jpg': 'B' } })
  })

  it('tries again to open a folder after an error', async () => {
    const from = new FakeFolder({ Trips: { 'a.jpg': 'A', 'b.jpg': 'B' } })
    const to = new FakeFolder()
    const { getDirectoryHandle } = to
    to.getDirectoryHandle = () => {
      to.getDirectoryHandle = getDirectoryHandle
      return Promise.reject(error('NotReadableError'))
    }
    const move = createTreeMover(to)
    const [first, second] = await filesAt(from, 'Trips/a.jpg', 'Trips/b.jpg')
    await expect(move(first)).rejects.toThrow('NotReadableError')
    await move(second)
    expect(await from.contents()).toEqual({ Trips: { 'a.jpg': 'A' } })
    expect(await to.contents()).toEqual({ Trips: { 'b.jpg': 'B' } })
  })
})

describe('removeEmptySubfolders', () => {
  const remove = async (trash, ...folders) => {
    const folder = new FakeFolder({ Trips: {}, '_Grimer trash': trash })
    await removeEmptySubfolders(folder, folders.map((folder) => ({ folder })))
    const { Trips, '_Grimer trash': left } = await folder.contents()
    expect(Trips).toEqual({}) // the user's one, empty too
    return left
  }

  it('removes the folders where the files were, and the ones that contain them', async () => {
    expect(await remove({ '.nomedia': '', Trips: { Rome: {} } }, 'Trips/Rome')).toEqual({ '.nomedia': '' })
    expect(await remove({ Trips: { Rome: {} } }, 'Trips', 'Trips/Rome')).toEqual({})
    expect(await remove({ Trips: { Rome: {} } }, 'Trips/Rome', 'Trips', 'Gone', '')).toEqual({})
  })

  it.each([
    ['a photo', { Trips: { Rome: { 'a.jpg': 'A' } } }],
    ['another file', { Trips: { Rome: { '.hidden': '' } } }],
    ['a folder, even an empty one', { Trips: { Rome: { Other: {} } } }]
  ])('leaves the ones with something inside: %s', async (_, trash) => {
    expect(await remove(trash, 'Trips/Rome')).toEqual(trash)
  })

  it('leaves the ones where the files were not', async () => {
    expect(await remove({ Trips: {}, Home: {} }, 'Trips', '')).toEqual({ Home: {} })
  })

  it('does not ask to remove a folder that is not empty: the system may do it with all that is inside', async () => {
    const folder = new FakeFolder({ '_Grimer trash': { Trips: { 'a.jpg': 'A' } } })
    const removeEntry = vi.spyOn(FakeFolder.prototype, 'removeEntry')
    await removeEmptySubfolders(folder, [{ folder: 'Trips' }])
    expect(removeEntry).not.toHaveBeenCalled()
  })

  it('leaves a file that another app adds between the check and the removal', async () => {
    const folder = new FakeFolder({ '_Grimer trash': { Trips: { Rome: {} } } })
    const { removeEntry } = FakeFolder.prototype
    vi.spyOn(FakeFolder.prototype, 'removeEntry').mockImplementationOnce(function (name, ...options) {
      this.folders.get(name).files.set('a.jpg', new Blob(['A']))
      return removeEntry.call(this, name, ...options)
    })
    await removeEmptySubfolders(folder, [{ folder: 'Trips/Rome' }])
    expect(await folder.contents()).toEqual({ '_Grimer trash': { Trips: { Rome: { 'a.jpg': 'A' } } } })
  })

  it('never fails, and needs no trash', async () => {
    await removeEmptySubfolders(new FakeFolder(), [{ folder: 'Trips' }])
  })
})

describe('trash folder', () => {
  it('is empty until something is moved there, and then lists only photos and videos', async () => {
    const folder = new FakeFolder()
    expect(await listTrash(folder)).toEqual([])
    expect(folder.folders.size).toBe(0)

    const trash = await openTrash(folder)
    trash.files.set('a.jpg', new Blob(['A'])).set('notes.txt', new Blob(['N']))
    expect(await openTrash(folder)).toBe(trash)
    expect([...trash.files.keys()]).toEqual(['.nomedia', 'a.jpg', 'notes.txt'])
    expect((await listTrash(folder)).map((file) => file.path)).toEqual(['a.jpg'])
  })

  it('lists what is in its subfolders too', async () => {
    const trash = { 'a.jpg': '1', Trips: { 'a.jpg': '2', Rome: { 'a.jpg': '3' } } }
    const files = await listTrash(new FakeFolder({ Trips: { 'b.jpg': '4' }, '_Grimer trash': trash }))
    expect(files.map((file) => file.path)).toEqual(['a.jpg', 'Trips/a.jpg', 'Trips/Rome/a.jpg'])
    expect([...(await readStamps(files)).keys()]).toEqual(files.map((file) => file.path))
  })

  it.each(['NotReadableError', 'NotFoundError'])('is not shorter, nor empty, when one of its subfolders cannot be read (%s)', async (name) => {
    const folder = new FakeFolder({ '_Grimer trash': { 'a.jpg': 'A', Trips: { 'b.jpg': 'B' } } })
    folder.folders.get('_Grimer trash').folders.get('Trips').values = () => { throw error(name) }
    await expect(listTrash(folder)).rejects.toThrow('Trips')
  })

  it('works without .nomedia', async () => {
    const folder = new FakeFolder()
    const trash = await folder.getDirectoryHandle('_Grimer trash', { create: true })
    trash.getFileHandle = () => Promise.reject(new TypeError('Name is not allowed.'))
    expect(await openTrash(folder)).toBe(trash)
  })

  it('does not hide the error when it cannot be read', async () => {
    const folder = { getDirectoryHandle: () => Promise.reject(error('NotAllowedError')) }
    await expect(listTrash(folder)).rejects.toThrow('NotAllowedError')
  })

  it('is not empty when the whole folder is gone: nobody can tell', async () => {
    const folder = new FakeFolder({ 'a.jpg': 'A' })
    await openTrash(folder)
    folder.isGone = true
    await expect(listTrash(folder)).rejects.toThrow('NotFoundError')
  })

  it('tells a file from another one with the same name', async () => {
    const folder = new FakeFolder()
    const read = async (content, lastModified) => {
      folder.files.set('a.jpg', new File([content], 'a.jpg', { lastModified }))
      return (await readStamps([placeFile(await folder.getFileHandle('a.jpg'), folder, 'Trips')])).get('Trips/a.jpg')
    }
    const stamp = await read('A', 1)
    expect(await read('A', 1)).toBe(stamp)
    expect(await read('AA', 1)).not.toBe(stamp)
    expect(await read('B', 2)).not.toBe(stamp)
    expect(await readStamps([placeFile(new FakeHandle(folder, 'gone.jpg'), folder, '')])).toEqual(new Map([['gone.jpg', null]]))
  })

  it('adds up the sizes, skipping the files that are gone', async () => {
    const folder = new FakeFolder({ 'a.jpg': 'AAA', 'b.jpg': 'BB' })
    const files = [await folder.getFileHandle('a.jpg'), new FakeHandle(folder, 'gone.jpg'), await folder.getFileHandle('b.jpg')]
    expect(await totalSize(files)).toBe(5)
    expect(await totalSize([])).toBe(0)
  })
})
