import { drawPhoto } from './thumbnails'

/**
 * A photo with a piece missing is loaded without errors, and may have nothing to show: it looks like a black one.
 * Returns a promise that rejects if it is so, or null when there is no doubt: to be sure the photo has to be decoded
 * once more, and most of them would only get slower. `image` is the <img> where the file has been loaded.
 */
export function checkNotBlank(file, image, signal) {
  const decode = async () => (await drawPhoto(file, 64, signal)).close()

  // Most formats show what there is, so only the very beginning shows nothing: too few bytes for all those pixels
  if (file.size < 2000 + image.naturalWidth * image.naturalHeight / 100) return decode()
  // These two show all or nothing: AVIF even when a single byte is wrong, WebP when it is shorter than it says
  if (/\.avif$/i.test(file.name)) return decode()
  if (/\.webp$/i.test(file.name)) return isWholeWebp(file).then((isWhole) => isWhole ? undefined : decode())
  return null
}

async function isWholeWebp(file) {
  const start = new DataView(await file.slice(0, 8).arrayBuffer())
  return start.getUint32(4, true) + 8 <= file.size
}
