import { scanDirectory } from './fileScanner'

export const TRASH_FOLDER = '_Grimer trash'

const CHUNK_SIZE = 4 * 1024 * 1024

/** The trash of the folder, created if it is not there yet. */
export async function openTrash(folder) {
  const trash = await folder.getDirectoryHandle(TRASH_FOLDER, { create: true })
  try {
    await trash.getFileHandle('.nomedia', { create: true }) // hides the trash from the Android gallery
  } catch (err) {
    console.warn('The gallery may show the photos in the trash:', err)
  }
  return trash
}

/** Photos and videos in the trash of the folder. It rejects when it cannot tell, for example if the folder is gone too. */
export async function listTrash(folder) {
  try {
    return await scanDirectory(await folder.getDirectoryHandle(TRASH_FOLDER))
  } catch (err) {
    if (err.name !== 'NotFoundError') throw err
    await folder.keys().next() // rejects if the folder cannot be read: an SD card may have been taken out
    return [] // no trash yet
  }
}

export async function totalSize(files) {
  const sizes = await Promise.all(files.map(async (handle) => {
    try {
      return (await handle.getFile()).size
    } catch {
      return 0 // already gone
    }
  }))
  return sizes.reduce((total, size) => total + size, 0)
}

/** By name, what changes when a file is replaced or modified. null when it cannot be read. */
export async function readStamps(files) {
  return new Map(await Promise.all(files.map(async (handle) => [handle.name, await readStamp(handle).catch(() => null)])))
}

const readStamp = async (handle) => stampOf(await handle.getFile())

export const stampOf = (file) => `${file.size} ${file.lastModified}`

/**
 * The file had disappeared before anything was done to it. Only a look at its folder can confirm it: when the folder
 * itself is gone, or cannot be reached, every file looks like this.
 */
export class GoneError extends Error {}

/** Reads a file that nothing has been done to yet: when it is not there it rejects with a GoneError. */
export async function readUntouched(handle) {
  try {
    return await handle.getFile()
  } catch (err) {
    throw err.name === 'NotFoundError' ? new GoneError(`${handle.name} is no longer there`, { cause: err }) : err
  }
}

/**
 * Returns a function that moves one file into the folder, and resolves to its new handle.
 * It never overwrites: when the name is in use the file becomes "photo (1).jpg".
 * It rejects when the file cannot be moved; the original is then left where it was. With a GoneError it was not there.
 */
export async function createMover(folder) {
  const taken = new Set()
  for await (const name of folder.keys()) taken.add(nameKey(name))

  const pickName = async (name) => {
    let candidate = freeName(name, taken)
    while (await findFile(folder, candidate)) { // added after the folder was read
      taken.add(nameKey(candidate))
      candidate = freeName(name, taken)
    }
    return candidate
  }

  return async (handle) => {
    const { name } = handle // move() changes it
    const moved = await moveDirectly(handle, folder, await pickName(name)) ??
      await moveByCopy(handle, folder, await pickName(name))
    taken.add(nameKey(moved.name))
    return moved
  }
}

/** The name itself or, when it is in use, the first free one among "photo (1).jpg", "photo (2).jpg"... */
export function freeName(name, taken) {
  const dot = name.lastIndexOf('.')
  const end = dot > 0 ? dot : name.length
  let candidate = name
  for (let n = 1; taken.has(nameKey(candidate)); n++) {
    candidate = `${name.slice(0, end)} (${n})${name.slice(end)}`
  }
  return candidate
}

/** Many disks, Android's included, take "A.jpg" and "a.jpg" for the same file. */
export const nameKey = (name) => name.normalize().toLowerCase()

/** Compares two files a piece at a time: a video can be too big for the memory. */
export async function sameContent(a, b) {
  if (a.size !== b.size) return false
  for (let start = 0; start < a.size; start += CHUNK_SIZE) {
    const [bytesA, bytesB] = await Promise.all([a, b].map(async (file) =>
      new Uint8Array(await file.slice(start, start + CHUNK_SIZE).arrayBuffer())
    ))
    if (bytesA.length !== bytesB.length) return false
    for (let i = 0; i < bytesA.length; i++) {
      if (bytesA[i] !== bytesB[i]) return false
    }
  }
  return true
}

/** Resolves to null when move() cannot be used and the original is still in its place. */
async function moveDirectly(handle, folder, newName) {
  if (!handle.move) return null
  let wasGone = false
  try {
    // Overwrites without asking, and there is no exclusive move: newName must have just been checked
    await handle.move(folder, newName)
  } catch (err) {
    console.warn('move() failed, trying with a copy:', handle.name, err)
    if (!(await isMissing(handle))) return null
    wasGone = err.name === 'NotFoundError' // with another error it may have been lost by move() itself
  }
  const moved = await findFile(folder, newName)
  if (!moved && wasGone) throw new GoneError(`${handle.name} is no longer there`)
  if (!moved) throw new Error(`${newName} not found after moving it`)
  return moved
}

/** Removes the original only when its copy is on the disk and has the same content. */
async function moveByCopy(handle, folder, newName) {
  const original = await readUntouched(handle)
  // If the app is closed before the end this file stays, usually empty, in the trash or in the user's folder
  const copy = await folder.getFileHandle(newName, { create: true })
  // Not empty: another app has created it since the name was checked. It is not ours to write or remove
  if ((await copy.getFile()).size > 0) throw new Error(`${newName} is already in use`)
  let isVerified = false
  try {
    await original.stream().pipeTo(await copy.createWritable())
    if (!(await sameContent(original, await copy.getFile()))) throw new Error('The copy is different from the original')
    isVerified = true
    if (await readStamp(handle) !== stampOf(original)) throw new Error('The original has changed since it was copied')
    await handle.remove()
  } catch (err) {
    // The copy can go only if the original is certainly there. When it cannot tell, isMissing() rejects and both stay
    const isOriginalMissing = await isMissing(handle)
    // By name is fine: the check above made sure that the file with this name is the one created here
    if (!isOriginalMissing) await folder.removeEntry(copy.name).catch((e) => console.warn('Copy left behind:', copy.name, e))
    if (!isOriginalMissing || !isVerified) throw err
  }
  return copy
}

async function isMissing(handle) {
  try {
    await handle.getFile()
    return false
  } catch (err) {
    if (err.name === 'NotFoundError') return true
    throw err
  }
}

async function findFile(folder, name) {
  try {
    return await folder.getFileHandle(name)
  } catch (err) {
    if (err.name === 'NotFoundError') return null
    throw err
  }
}
