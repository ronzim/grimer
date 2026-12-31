import { joinPath, placeFile } from './placedFile'

export const TRASH_FOLDER = '_Grimer trash'

const EXTENSIONS = {
  photo: ['jpg', 'jpeg', 'jfif', 'png', 'apng', 'gif', 'webp', 'avif', 'bmp', 'jxl', 'mpo'],
  // What is inside matters more than the extension: when the browser cannot play it, the card says so
  video: ['mp4', 'm4v', 'mov', 'webm', 'mkv', '3gp', '3gpp', '3g2'],
  // Photos and videos that no Chromium browser can show
  skipped: [
    'heic', 'heif', 'hif', 'jp2', 'tif', 'tiff',
    'dng', 'arw', 'cr2', 'cr3', 'nef', 'nrw', 'orf', 'pef', 'raf', 'rw2', 'srw',
    'avi', 'flv', 'm2ts', 'mpeg', 'mpg', 'mts', 'ogv', 'wmv'
  ]
}

const KINDS = new Map(Object.entries(EXTENSIONS).flatMap(([kind, extensions]) => extensions.map((extension) => [extension, kind])))

const extensionOf = (name) => name.toLowerCase().split('.').pop()

const kindOf = (name) => KINDS.get(extensionOf(name))

/** Tells a video from a photo. The browser leaves the type of some files empty, .mov for example, and a handle has none. */
export const isVideo = ({ type, name }) => /^(image|video)\//.test(type) ? type.startsWith('video/') : kindOf(name) === 'video'

// At every level: the hidden ones, with the thumbnails of the gallery for example, and the trash of each folder
const isLeftAlone = (folderName) => folderName.startsWith('.') || folderName === TRASH_FOLDER

/**
 * Looks for photos and videos in the folder and, only `withSubfolders`, in the ones inside it, at every level. Returns:
 * - files: the ones that can be shown, as in placedFile.js
 * - skipped: how many cannot be shown, by extension
 * - unreadable: the paths of the subfolders that could not be read, or not to the end
 * - hasOtherFolders: whether there are subfolders where it did not look, because it was not asked to
 */
export async function scanFolder(root, { withSubfolders = false } = {}) {
  const files = []
  const skipped = new Map()
  const unreadable = []
  let hasOtherFolders = false

  const scan = async (dirHandle, folder) => {
    const subfolders = []
    for await (const entry of dirHandle.values()) {
      if (entry.kind !== 'file') {
        if (!isLeftAlone(entry.name)) subfolders.push(entry)
        continue
      }
      const kind = kindOf(entry.name)
      if (kind === 'photo' || kind === 'video') {
        files.push(placeFile(entry, dirHandle, folder))
      } else if (kind === 'skipped' && !entry.name.startsWith('.')) {
        const extension = extensionOf(entry.name)
        skipped.set(extension, (skipped.get(extension) ?? 0) + 1)
      }
    }

    if (!withSubfolders) {
      hasOtherFolders = subfolders.length > 0
      return
    }
    for (const subfolder of subfolders) {
      const path = joinPath(folder, subfolder.name)
      try {
        await scan(subfolder, path)
      } catch (err) {
        console.warn('Cannot read the folder:', path, err)
        unreadable.push(path)
      }
    }
  }

  await scan(root, '')
  return { files, skipped, unreadable, hasOtherFolders }
}

/** Tells what is not shown, given the result of scanFolder(). Empty if there is nothing to say. */
export const describeSkipped = ({ files, skipped, unreadable, hasOtherFolders }) => [
  describeFolders(unreadable),
  describeFiles(skipped),
  files.length === 0 && hasOtherFolders && 'To look in its subfolders too, turn on "Include subfolders"'
].filter(Boolean).join('. ')

/** For example "Skipped 1 folder that cannot be read: Trips/Rome". Empty if there are none. */
function describeFolders(paths) {
  if (paths.length === 0) return ''
  return `Skipped ${paths.length} ${paths.length === 1 ? 'folder' : 'folders'} that cannot be read: ${listSome(paths)}`
}

/** The first paths, for a message. */
export const listSome = (paths) => `${paths.slice(0, 3).join(', ')}${paths.length > 3 ? '...' : ''}`

/** For example "Skipped 12 files: 10 HEIC, 2 DNG", from the most common type. Empty if there are none. */
function describeFiles(skipped) {
  if (skipped.size === 0) return ''
  const total = [...skipped.values()].reduce((sum, count) => sum + count)
  const types = [...skipped]
    .sort(([a, countA], [b, countB]) => countB - countA || (a < b ? -1 : 1))
    .map(([extension, count]) => `${count} ${extension.toUpperCase()}`)
  return `Skipped ${total} ${total === 1 ? 'file' : 'files'}: ${types.join(', ')}`
}
