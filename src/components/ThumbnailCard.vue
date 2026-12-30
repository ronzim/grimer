<script setup>
import { ref, watch } from 'vue'
import { isVideo } from '../utils/fileScanner'
import { distanceToVisible, watchProximity } from '../utils/proximity'
import { createThumbnail } from '../utils/thumbnails'

const props = defineProps({
  fileHandle: {
    type: Object,
    required: true
  },
  scroller: Object // the element that scrolls the cards; null until it is in the page
})

const card = ref(null)
const canvas = ref(null)
const state = ref('loading') // loading, loaded, failed
const isNear = ref(false) // to what is on screen: only then the thumbnail is in memory

// Once both are in the page: with the first cards the scroller comes last, but a card can be added when it is already there
watch(() => card.value && props.scroller, (scroller, _, onCleanup) => {
  if (scroller) onCleanup(watchProximity(card.value, scroller, (value) => { isNear.value = value }))
}, { flush: 'post' })

const draw = (bitmap) => {
  canvas.value.width = bitmap.width
  canvas.value.height = bitmap.height
  // Not in the memory of the GPU, that a phone can empty while the app is in the background
  canvas.value.getContext('2d', { willReadFrequently: true }).drawImage(bitmap, 0, 0)
}

const clear = () => {
  canvas.value.width = 0 // frees its memory now
  canvas.value.height = 0
}

watch([isNear, () => props.fileHandle], async ([isNear, fileHandle], _, onCleanup) => {
  state.value = 'loading'
  if (!isNear) return
  const controller = new AbortController()
  const { signal } = controller
  onCleanup(() => { // the card is far, or gone
    controller.abort()
    clear()
  })

  try {
    const size = Math.ceil(card.value.clientWidth * devicePixelRatio)
    const getDistance = () => distanceToVisible(card.value, props.scroller)
    const bitmap = await createThumbnail(fileHandle, size, { signal, getDistance })
    try {
      if (signal.aborted) return
      draw(bitmap)
      state.value = 'loaded'
    } finally {
      bitmap.close()
    }
  } catch (err) {
    if (signal.aborted) return
    console.error('Error making the thumbnail:', fileHandle.name, err)
    state.value = 'failed'
  }
})
</script>

<template>
  <div ref="card" class="media-card">
    <div v-if="state === 'loading'" class="loading">Loading...</div>
    <div v-if="state === 'failed'" class="error">Cannot show {{ fileHandle.name }}</div>
    <canvas v-show="state !== 'failed'" ref="canvas" width="0" height="0" role="img" :aria-label="fileHandle.name"></canvas>
    <svg v-if="state === 'loaded' && isVideo(fileHandle.name)" class="video-sign" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="12" />
      <path d="M9 6.5v11l9-5.5z" />
    </svg>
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

canvas {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.loading {
  color: #666;
  position: absolute;
}

.error {
  color: #aaa;
  padding: 1rem;
  overflow-wrap: anywhere; /* long file names */
}

.video-sign {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 24px;
  fill: rgba(0,0,0,0.7);
}

.video-sign path {
  fill: white;
}
</style>
