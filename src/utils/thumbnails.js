import { isVideo } from './fileScanner'

const VIDEO_TIMEOUT = 10_000 // ms: a video that never gets ready must not stop the ones after it

// While it is being decoded a 12-megapixel photo takes 48 MB, whatever the size of its thumbnail
const photoTurn = createTurns(2)
const videoTurn = createTurns(1)

/**
 * Resolves to a small picture of a photo, or of the first frame of a video: an ImageBitmap of at most `size` pixels
 * per side, that the caller has to close. It rejects when the file cannot be shown, or when `signal` is aborted; but
 * the decoding of a photo cannot be stopped, so a picture may still come after that. `getDistance` tells how far the
 * thumbnail is from the screen: the nearest come first.
 */
export function createThumbnail(fileHandle, size, { signal, getDistance }) {
  const [inTurn, draw] = isVideo(fileHandle.name) ? [videoTurn, drawVideo] : [photoTurn, drawPhoto]
  return inTurn(async () => {
    const file = await fileHandle.getFile() // only now: while it was waiting, the file may have changed
    signal.throwIfAborted()
    return draw(file, size, signal)
  }, { signal, getDistance })
}

/**
 * Returns a function that runs each task when its turn comes: at most `limit` together, and the next one is always
 * the one with the smallest distance at that moment. A task aborted while it waits never runs.
 */
export function createTurns(limit) {
  const waiting = new Set()
  let running = 0

  const startNext = () => {
    if (running === limit || waiting.size === 0) return
    let next
    let shortest = Infinity
    for (const turn of waiting) {
      const distance = turn.getDistance()
      if (!next || distance < shortest) [next, shortest] = [turn, distance]
    }
    waiting.delete(next)
    running++
    next.start()
  }

  return async (task, { signal, getDistance }) => {
    signal.throwIfAborted()
    await new Promise((resolve, reject) => {
      const turn = { getDistance, start: resolve }
      waiting.add(turn)
      signal.addEventListener('abort', () => { if (waiting.delete(turn)) reject(signal.reason) }, { once: true })
      startNext()
    })
    try {
      return await task()
    } finally {
      running--
      startNext()
    }
  }
}

/** The browser decodes in the background, turns the photo as its EXIF data says and keeps only the resized copy. */
async function drawPhoto(file, size) {
  const bitmap = await createImageBitmap(file, { resizeWidth: size, resizeQuality: 'medium' })
  if (bitmap.height <= size) return bitmap
  try { // the proportions are known only now: a long screenshot would be much bigger than its tile
    return await createImageBitmap(bitmap, { resizeHeight: size, resizeQuality: 'medium' })
  } finally {
    bitmap.close()
  }
}

/** The player is never in the page, and it is gone as soon as the frame is drawn. */
async function drawVideo(file, size, signal) {
  const limit = AbortSignal.any([signal, AbortSignal.timeout(VIDEO_TIMEOUT)])
  const video = document.createElement('video')
  const url = URL.createObjectURL(file)
  try {
    video.muted = true
    video.preload = 'metadata'
    video.src = url
    await nextEvent(video, 'loadedmetadata', limit)
    if (!video.videoWidth) throw new Error('The video has no picture')
    // Without a seek, a phone that saves data may never read a frame. The first one is what the swipe shows
    video.currentTime = 0
    await nextEvent(video, 'seeked', limit)

    const scale = size / Math.max(video.videoWidth, video.videoHeight)
    const canvas = new OffscreenCanvas(Math.ceil(video.videoWidth * scale), Math.ceil(video.videoHeight * scale))
    const context = canvas.getContext('2d')
    context.imageSmoothingQuality = 'medium'
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    return canvas.transferToImageBitmap()
  } finally {
    video.removeAttribute('src')
    video.load() // frees the player now, not when the memory is cleaned up
    URL.revokeObjectURL(url)
  }
}

function nextEvent(video, type, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    video.addEventListener(type, resolve, { once: true })
    video.addEventListener('error', () => reject(video.error), { once: true })
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
}
