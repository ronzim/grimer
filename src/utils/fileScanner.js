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

/** The photos and videos in the folder. */
export const scanDirectory = async (dirHandle) => (await scanFolder(dirHandle)).files

/** Like scanDirectory(), but it also counts by extension the photos and videos that cannot be shown. */
export async function scanFolder(dirHandle) {
  const files = []
  const skipped = new Map()
  
  // Iterate through the directory
  for await (const entry of dirHandle.values()) {
    if (entry.kind !== 'file') continue // Optional: Recursion could go here if requested
    const kind = kindOf(entry.name)
    if (kind === 'photo' || kind === 'video') {
      files.push(entry) // Keep the handle
    } else if (kind === 'skipped' && !entry.name.startsWith('.')) {
      const extension = extensionOf(entry.name)
      skipped.set(extension, (skipped.get(extension) ?? 0) + 1)
    }
  }
  
  return { files, skipped }
}

/** For example "Skipped 12 files: 10 HEIC, 2 DNG", from the most common type. Empty if there are none. */
export function describeSkipped(skipped) {
  if (skipped.size === 0) return ''
  const total = [...skipped.values()].reduce((sum, count) => sum + count)
  const types = [...skipped]
    .sort(([a, countA], [b, countB]) => countB - countA || (a < b ? -1 : 1))
    .map(([extension, count]) => `${count} ${extension.toUpperCase()}`)
  return `Skipped ${total} ${total === 1 ? 'file' : 'files'}: ${types.join(', ')}`
}
