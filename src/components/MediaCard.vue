<script setup>
import { ref, shallowRef, watch } from 'vue'
import { checkNotBlank } from '../utils/blankPhoto'
import { isVideo } from '../utils/fileScanner'
import { formatSize } from '../utils/formatSize'

const props = defineProps({
  fileHandle: {
    type: Object,
    required: true
  },
  isActive: Boolean, // false while the card is only preloading, hidden
  onVisible: Function // called with the file when it is on screen, or the message that it cannot be shown
})

const file = shallowRef(null) // null until it is read, or if it cannot be
const objectUrl = ref(null)
const state = ref('loading') // loading, loaded, failed
const image = ref(null)
const isCovered = ref(false) // a big photo is ready, but "Loading..." must take the place of the previous one first
let controller // aborted when the file has changed, or the card is gone
let blankCheck = null // of the photo that has been loaded: rejects if it has nothing to show

watch(() => props.fileHandle, async (fileHandle, _, onCleanup) => {
  let url = null
  controller = new AbortController()
  const { signal } = controller
  onCleanup(() => {
    controller.abort()
    if (url) URL.revokeObjectURL(url)
  })

  file.value = null
  objectUrl.value = null
  blankCheck = null
  isCovered.value = false
  state.value = 'loading'
  try {
    const newFile = await fileHandle.getFile()
    if (signal.aborted) return
    url = URL.createObjectURL(newFile)
    file.value = newFile
    objectUrl.value = url
  } catch (err) {
    if (signal.aborted) return
    console.error('Error loading file:', err)
    state.value = 'failed'
  }
}, { immediate: true })

const onMediaEvent = (e, newState) => {
  if (e.target.src !== objectUrl.value) return // an event of the previous file
  state.value = newState
  if (newState === 'loaded' && e.target === image.value) checkPhoto()
}

const checkPhoto = async () => {
  const { signal } = controller
  blankCheck = checkNotBlank(file.value, image.value, signal)
  try {
    await blankCheck
  } catch (err) {
    if (signal.aborted) return
    console.error('Nothing to show in the file:', err)
    isCovered.value = false
    state.value = 'failed'
  }
}

/** To be called when the photo or the message is on screen. Until it is known not to be blank, a photo is not visible. */
const tellVisible = async () => {
  if (blankCheck && state.value === 'loaded') {
    const { signal } = controller
    const isBlank = await blankCheck.then(() => false, () => true)
    if (isBlank || signal.aborted) return
  }
  props.onVisible(props.fileHandle)
}

// Drawing takes time even after decode(), over a second for the biggest photos, and until then the previous
// one is still on screen. Only this entry tells when it is over.
const canSeeDrawing = PerformanceObserver.supportedEntryTypes.includes('element')

watch(image, (img, _, onCleanup) => {
  if (!img || !canSeeDrawing) return
  const observer = new PerformanceObserver((list) => {
    if (list.getEntries().some((entry) => entry.element === img)) tellVisible()
  })
  observer.observe({ type: 'element' })
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })

// The browser may not keep bigger photos decoded (100 MB), so preloading does not make them faster to draw
const BIG_PHOTO = 25e6 // pixels

const nextFrame = () => new Promise(requestAnimationFrame)

watch([state, () => props.isActive], async (_new, _old, onCleanup) => {
  if (state.value === 'loading') return
  let isSuperseded = false
  onCleanup(() => { isSuperseded = true })

  const img = image.value
  if (img && img.naturalWidth * img.naturalHeight > BIG_PHOTO) {
    isCovered.value = true
    if (!props.isActive) return
    await nextFrame()
    await nextFrame()
    if (isSuperseded) return
    isCovered.value = false
  } else if (img) {
    try {
      await img.decode() // while preloading too: when its turn comes it is ready
    } catch (err) {
      if (isSuperseded) return
      console.error('Error decoding file:', err)
      state.value = 'failed'
      return
    }
  }
  if (img && canSeeDrawing) return

  await nextFrame()
  await nextFrame()
  if (!isSuperseded && props.isActive) tellVisible()
}, { flush: 'post' })
</script>

<template>
  <div class="media-card">
    <div v-if="state === 'loading' || isCovered" class="loading">Loading...</div>
    <div v-if="state === 'failed'" class="error">
      <p class="name">{{ fileHandle.name }}</p>
      <p v-if="file">{{ formatSize(file.size) }}</p>
      <p>Preview not available</p>
    </div>
    <template v-else-if="objectUrl">
      <!-- loadeddata may never come: to save data, a phone may read only the metadata until it plays -->
      <video 
        v-if="isVideo(file)" 
        :src="objectUrl" 
        controls 
        playsinline
        preload="metadata"
        class="media-content"
        @loadedmetadata="onMediaEvent($event, $event.target.videoWidth ? 'loaded' : 'failed')"
        @error="onMediaEvent($event, 'failed')"
      ></video>
      <!-- decoding="sync": the photo comes together with the rest of the page. Otherwise the browser may draw the page
           first and the photo later, and "Delete", that waits for the drawing, would turn on with nothing to see -->
      <img 
        v-else 
        ref="image"
        :src="objectUrl" 
        :alt="fileHandle.name" 
        class="media-content"
        :class="{ covered: isCovered }"
        elementtiming="photo"
        decoding="sync"
        draggable="false"
        @load="onMediaEvent($event, 'loaded')"
        @error="onMediaEvent($event, 'failed')"
      />
    </template>
  </div>
</template>

<style scoped>
.media-card {
  width: 100%;
  height: 100%;
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: black;
  display: flex;
  align-items: center;
  justify-content: center;
  user-select: none;
}

.media-content {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  pointer-events: none; /* Prevent drag conflicts with swipe */
}

video.media-content {
  pointer-events: auto; /* Allow video controls */
}

.covered {
  visibility: hidden;
}

.error {
  color: #aaa;
  padding: 1rem;
  overflow-wrap: anywhere; /* long file names */
}

.error p {
  margin: 0.5rem 0;
}

.name {
  color: var(--color-text);
}

.loading {
  color: #666;
  position: absolute; /* takes no space from the photo that is coming */
  pointer-events: none;
}
</style>
