import { drawPhoto } from './thumbnails'

/**
 * A photo with a piece missing is loaded without errors, and may have nothing to show: it looks like a black one.
 * Rejects if it is so. `image` is the <img> where the file has been loaded.
 *
 * To be sure the photo has to be decoded once more, so only when something is odd. It is done in the background:
 * drawing the <img> on a small canvas would be simpler, but it decodes again too, and the page stops meanwhile.
 */
export async function checkNotBlank(file, image, signal) {
  if (await mayBeBlank(file, image)) (await drawPhoto(file, 64, signal)).close()
}

async function mayBeBlank(file, { naturalWidth, naturalHeight }) {
  // Most formats show what there is, so only the very beginning shows nothing: too few bytes for all those pixels.
  // 70 KB more, because the EXIF data come first and can take 64. Whole photos this small are checked too: it is quick
  if (file.size < 70_000 + naturalWidth * naturalHeight / 100) return true

  const [start, end] = await Promise.all([readBytes(file.slice(0, 12)), readBytes(file.slice(-16))])
  if (end.every((byte) => byte === end[0])) return true // as long as it should be, but not written to the end: zeros, or 0xff

  // Some formats show little or nothing. The name does not tell which one it is: many a .jpg is really a WebP
  const signature = String.fromCharCode(...start)
  if (signature.startsWith('RIFF')) { // WebP: enough to know that it is not shorter than it says
    return new DataView(start.buffer).getUint32(4, true) + 8 > file.size
  }
  const isAvif = signature.startsWith('ftyp', 4)
  const isJxl = signature.startsWith('JXL ', 4) || signature.startsWith('\xff\x0a')
  return isAvif || isJxl // for an AVIF a single wrong byte is enough
}

const readBytes = async (blob) => new Uint8Array(await blob.arrayBuffer())
