<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import FolderOptions from './FolderOptions.vue'
import FolderSign from './FolderSign.vue'
import MediaCard from './MediaCard.vue'

const props = defineProps({
  file: Object, // undefined when every file has been swiped
  nextFile: Object, // preloaded; undefined on the last file
  index: Number, // of the file; equal to totalCount when every file has been swiped
  totalCount: Number,
  markedCount: Number,
  trashCount: Number,
  skippedText: String, // about what is in the folder but cannot be shown; empty if there is nothing
  onMarkDelete: Function,
  onKeep: Function,
  onNext: Function,
  onUndo: Function,
  onReview: Function,
  onOpenTrash: Function,
  onSelectFolder: Function
})

// For the next folder
const sortOrder = defineModel('sortOrder', { type: String, required: true })
const withSubfolders = defineModel('withSubfolders', { type: Boolean, required: true })

const SWIPE_THRESHOLD = 100 // px needed to choose
const DIRECTION_THRESHOLD = 10 // px after which the gesture is horizontal or ignored

const visibleFile = shallowRef(null) // the current file, once it is on screen
let visibleSince = 0
const canDelete = computed(() => visibleFile.value === props.file)
// The next file waits for the current one to be visible, not to slow it down
const cards = computed(() => canDelete.value && props.nextFile ? [props.file, props.nextFile] : [props.file])

// A file that comes back with "Undo" is loaded again: that it was visible before does not count
watch(() => props.file, () => { visibleFile.value = null })

const xOffset = ref(0)
const pressedFile = shallowRef() // the file that was visible when a finger, a mouse button or a key went down
const isNewPhoto = ref(false) // since the last choice or "Undo", and until the next gesture
let gesture = null // the swipe in progress: { pointerId, startX, startY, isHorizontal }

const onVisible = (file) => {
  visibleFile.value = file
  visibleSince = performance.now()
}

// While the browser is busy drawing a photo, events wait: they are about what was on screen when they happened
const visibleFileAt = (e) => e.timeStamp >= visibleSince ? visibleFile.value : null

const resetGesture = () => {
  gesture = null
  xOffset.value = 0
}

// A swipe is one finger (or the left mouse button) that starts on the photo and
// moves horizontally until it is released. Anything else must not choose.
const onPointerDown = (e) => {
  resetGesture()
  if (!e.isPrimary) return // another finger is already down
  pressedFile.value = visibleFileAt(e)
  // Buttons are outside the card, and the browser keeps the events of the video controls to itself
  if (!e.target.closest('.card-area') || document.fullscreenElement) return
  isNewPhoto.value = false
  gesture = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, isHorizontal: false }
}

const onPointerMove = (e) => {
  if (e.pointerId !== gesture?.pointerId) return
  if (!(e.buttons & 1)) return resetGesture() // other mouse button, or released without a pointerup
  const dx = e.clientX - gesture.startX
  const dy = e.clientY - gesture.startY
  if (!gesture.isHorizontal) {
    if (Math.hypot(dx, dy) < DIRECTION_THRESHOLD) return
    if (Math.abs(dx) <= Math.abs(dy)) return resetGesture()
    gesture.isHorizontal = true
    // Not before: capturing on pointerdown would take the taps away from the video
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  xOffset.value = dx
}

const onPointerUp = (e) => {
  if (e.pointerId !== gesture?.pointerId) return
  const dx = e.clientX - gesture.startX
  const dy = e.clientY - gesture.startY
  const isSwipe = gesture.isHorizontal && Math.abs(dx) > SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)
  resetGesture()
  if (!isSwipe) return
  const seenFile = pressedFile.value
  pressedFile.value = undefined // this press is over: no click comes after a swipe
  if (dx < 0) handleKeep()
  else handleDelete(seenFile)
}

const onPointerCancel = (e) => {
  if (e.pointerId === gesture?.pointerId) resetGesture()
}

const onTouchMove = (e) => {
  // Otherwise Chromium takes a fast swipe for a fling, and drops the tap that follows as "stop the fling"
  e.preventDefault()
  // The second finger may be on the video controls, where we get no pointerdown
  if (e.touches.length > 1) resetGesture()
}

const onKeyDown = (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return
  if (e.repeat) e.preventDefault() // or Enter, held down, would choose again and again
  else pressedFile.value = visibleFileAt(e)
}

const onDeleteClick = (e) => {
  // Assistive technologies click without pressing anything
  handleDelete(pressedFile.value === undefined ? visibleFileAt(e) : pressedFile.value)
}

const handleDelete = (seenFile) => {
  if (!props.file || seenFile !== props.file) return // the choice started before the photo was visible
  props.onMarkDelete(props.file)
  goNext()
}

const handleKeep = () => {
  if (!props.file) return
  props.onKeep(props.file)
  goNext()
}

const goNext = () => {
  isNewPhoto.value = true
  props.onNext()
}

const handleUndo = () => {
  isNewPhoto.value = true
  props.onUndo()
}
</script>

<template>
  <div 
    class="swipe-container"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @touchmove="onTouchMove"
    @keydown="onKeyDown"
    @click="pressedFile = undefined"
  >
    <div class="top-bar">
      <div v-if="file" class="progress">
        <span class="counter">{{ index + 1 }} / {{ totalCount }}</span>
        <span v-if="skippedText" class="skipped" :title="skippedText">{{ skippedText }}</span>
      </div>
      <div v-if="file" class="top-actions">
        <button v-if="markedCount > 0" @click="onReview">Review {{ markedCount }} marked</button>
        <button v-if="trashCount > 0" @click="onOpenTrash">Trash ({{ trashCount }})</button>
      </div>
      <!-- Always there and always in the same place: a second quick tap must not find another button -->
      <button class="btn-undo" :disabled="index === 0" @click="handleUndo">Undo</button>
    </div>

    <!-- The area stays still: a swipe can start on it while the card is moving back to its place -->
    <div v-if="file" class="card-area">
      <!-- inert while it is dragged: a second finger on the video controls would not reach us otherwise -->
      <div class="card-wrapper" :class="{ 'new-photo': isNewPhoto }" :inert="xOffset !== 0" :style="{ transform: `translateX(${xOffset}px) rotate(${xOffset * 0.05}deg)` }">
        <!-- With the same key, the preloaded card becomes the current one without loading again -->
        <MediaCard
          v-for="card in cards"
          :key="card.path"
          :class="{ preloading: card !== file }"
          :fileHandle="card"
          :isActive="card === file"
          :onVisible="onVisible"
        />

        <FolderSign v-if="file.folder" :folder="file.folder" />

        <!-- Overlay Labels -->
        <div v-if="xOffset > 50 && pressedFile === file" class="overlay delete">DELETE</div>
        <div v-if="xOffset < -50" class="overlay keep">KEEP</div>
      </div>
    </div>
    <div v-else class="empty-state">
      <h2>All Done!</h2>
      <p v-if="skippedText" class="skipped">{{ skippedText }}</p>
      <div class="end-actions">
        <button v-if="markedCount > 0" @click="onReview">Review Deletions</button>
        <button v-if="trashCount > 0" @click="onOpenTrash">Trash ({{ trashCount }})</button>
        <FolderOptions v-model:sortOrder="sortOrder" v-model:withSubfolders="withSubfolders" />
        <button @click="onSelectFolder">Open Folder</button>
      </div>
    </div>

    <!-- Controls for non-touch -->
    <div v-if="file" class="controls">
      <button class="btn-keep" @click="handleKeep">Keep (Left)</button>
      <!-- Not "disabled": the keyboard focus would be lost at every photo -->
      <button class="btn-del" :aria-disabled="!canDelete" @click="onDeleteClick">Delete (Right)</button>
    </div>
  </div>
</template>

<style scoped>
.swipe-container {
  width: 100%;
  height: 100%;
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  overflow: hidden;
  touch-action: none; /* Crucial for custom gestures */
}

.card-area {
  width: 90%;
  height: 70%;
}

.card-wrapper {
  width: 100%;
  height: 100%;
  transition: transform 0.1s linear; /* Smooth drag */
  position: relative;
  z-index: 2;
}

.card-wrapper:not(:active) {
  transition: transform 0.3s ease-out; /* Snap back */
}

.card-wrapper.new-photo {
  transition: none; /* It is in its place at once, it does not come from where the last one was released */
}

.preloading {
  position: absolute;
  inset: 0;
  visibility: hidden;
}

.overlay {
  position: absolute;
  top: 20px;
  padding: 10px 20px;
  border-radius: 8px;
  font-weight: bold;
  font-size: 2rem;
  z-index: 10;
  border: 4px solid;
}

.overlay.delete {
  left: 20px;
  color: var(--color-danger);
  border-color: var(--color-danger);
  transform: rotate(-15deg);
}

.overlay.keep {
  right: 20px;
  color: var(--color-success);
  border-color: var(--color-success);
  transform: rotate(15deg);
}

/* It fills the space above the card */
.top-bar {
  position: absolute;
  top: 0;
  width: 90%;
  height: 15%;
  box-sizing: border-box;
  padding-top: env(safe-area-inset-top, 0px);
  display: grid;
  grid-template: "counter actions undo" / 1fr auto 1fr;
  align-content: safe center;
  align-items: center;
  gap: 8px;
  z-index: 5;
  font-size: 0.85rem; /* counter and buttons have to fit in 320 px */
  white-space: nowrap;
}

.top-bar button {
  padding: 0.7em;
}

.progress {
  grid-area: counter;
  min-width: 0; /* a long list of skipped files is cut, and "Undo" stays in its place */
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.2;
}

.counter {
  font-variant-numeric: tabular-nums;
}

.skipped {
  color: #aaa;
}

/* Under the counter there is room for two lines. All of it is in "All Done!" */
.progress .skipped {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  white-space: normal;
  text-align: left;
  font-size: 0.75rem;
}

.top-actions {
  grid-area: actions;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.btn-undo {
  grid-area: undo;
  justify-self: end;
}

@media (max-width: 599px) {
  .top-bar {
    /* The second row keeps its space when it is empty, or "Undo" would move */
    grid-template: "counter undo" auto "actions actions" minmax(2.8em, auto) / 1fr auto;
  }
}

.empty-state,
.end-actions {
  display: flex;
  flex-direction: column;
  gap: min(20px, 3vh); /* less on a phone held sideways, or the last button would be cut */
}

.empty-state {
  align-items: center;
  max-width: 90%;
}

.empty-state .skipped {
  margin: -1rem 0 0; /* in the space under the title */
  font-size: 0.9rem;
  line-height: 1.3;
}

@media (max-height: 400px) {
  .empty-state h2 {
    margin-top: 0; /* room for the message */
  }
}

.controls {
  position: absolute;
  bottom: calc(min(20px, 3%) + env(safe-area-inset-bottom, 0px)); /* less in landscape, not to cover the photo */
  display: flex;
  gap: 20px;
  z-index: 5;
}

.btn-del {
  background-color: rgba(255, 68, 68, 0.2);
  color: var(--color-danger);
  border: 1px solid var(--color-danger);
  transition: opacity 0.2s; /* no flicker when the photo is ready at once */
}

.btn-del[aria-disabled="true"] {
  opacity: 0.5;
  cursor: default;
}

.btn-keep {
  background-color: rgba(68, 221, 68, 0.2);
  color: var(--color-success);
  border: 1px solid var(--color-success);
}
</style>
