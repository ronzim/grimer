<script setup>
import { ref, watch } from 'vue'

const props = defineProps({
  fileHandle: {
    type: Object,
    required: true
  },
  isActive: Boolean, // false while the card is only preloading, hidden
  onVisible: Function // called with the file when it is on screen, or the message that it cannot be shown
})

const objectUrl = ref(null)
const isVideo = ref(false)
const state = ref('loading') // loading, loaded, failed
const image = ref(null)
const isCovered = ref(false) // a big photo is ready, but "Loading..." must take the place of the previous one first

watch(() => props.fileHandle, async (fileHandle, _, onCleanup) => {
  let url = null
  let isSuperseded = false
  onCleanup(() => { // the file has changed, or the card is gone
    isSuperseded = true
    if (url) URL.revokeObjectURL(url)
  })

  objectUrl.value = null
  isCovered.value = false
  state.value = 'loading'
  try {
    const file = await fileHandle.getFile()
    if (isSuperseded) return
    url = URL.createObjectURL(file)
    isVideo.value = file.type.startsWith('video/')
    objectUrl.value = url
  } catch (err) {
    if (isSuperseded) return
    console.error('Error loading file:', err)
    state.value = 'failed'
  }
}, { immediate: true })

const onMediaEvent = (e, newState) => {
  if (e.target.src === objectUrl.value) state.value = newState // not an event of the previous file
}

// Drawing takes time even after decode(), over a second for the biggest photos, and until then the previous
// one is still on screen. Only this entry tells when it is over.
const canSeeDrawing = PerformanceObserver.supportedEntryTypes.includes('element')

watch(image, (img, _, onCleanup) => {
  if (!img || !canSeeDrawing) return
  const observer = new PerformanceObserver((list) => {
    if (list.getEntries().some((entry) => entry.element === img)) props.onVisible(props.fileHandle)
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
  if (!isSuperseded && props.isActive) props.onVisible(props.fileHandle)
}, { flush: 'post' })
</script>

<template>
  <div class="media-card">
    <div v-if="state === 'loading' || isCovered" class="loading">Loading...</div>
    <div v-if="state === 'failed'" class="error">Cannot show {{ fileHandle.name }}</div>
    <template v-else-if="objectUrl">
      <!-- loadeddata may never come: to save data, a phone may read only the metadata until it plays -->
      <video 
        v-if="isVideo" 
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

.loading {
  color: #666;
  position: absolute; /* takes no space from the photo that is coming */
  pointer-events: none;
}
</style>
