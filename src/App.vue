<script setup>
import { ref, onMounted, reactive } from 'vue'
import IntroScreen from './components/IntroScreen.vue'
import ErrorModal from './components/ErrorModal.vue'
import SwipeScreen from './components/SwipeScreen.vue'
import ReviewScreen from './components/ReviewScreen.vue'
import TrashScreen from './components/TrashScreen.vue'
import { scanDirectory } from './utils/fileScanner'
import { formatSize } from './utils/formatSize'
import { createMover, listTrash, openTrash, totalSize } from './utils/trash'

const isSupported = ref(true)
const currentView = ref('intro') // intro, swiping, review, trash
let folder = null
const files = ref([])
const currentIndex = ref(0) // position in files; files.length means all swiped
const markedFiles = reactive(new Set())
const trashFiles = ref([])
const isLoading = ref(false)
const isBusy = ref(false) // files are being moved or deleted

onMounted(() => {
  if (!('showDirectoryPicker' in window)) {
    isSupported.value = false
  }
})

const handleSelectFolder = async () => {
  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' })
    isLoading.value = true
    const scanned = await scanDirectory(handle)
    const trashed = await listTrash(handle)
    isLoading.value = false
    
    if (scanned.length === 0 && trashed.length === 0) {
      alert('No scanable media found in this folder!')
      return
    }
    
    folder = handle
    files.value = scanned
    trashFiles.value = trashed
    markedFiles.clear()
    currentIndex.value = 0
    currentView.value = 'swiping'
  } catch (err) {
    isLoading.value = false
    if (err.name !== 'AbortError') {
      console.error('Error selecting folder:', err)
      alert('Failed to access folder.')
    }
  }
}

const handleMarkDelete = (fileHandle) => {
  markedFiles.add(fileHandle)
}

const handleKeep = (fileHandle) => {
  markedFiles.delete(fileHandle) // the last choice wins
}

const handleNext = () => {
  currentIndex.value++
  if (currentIndex.value >= files.value.length && markedFiles.size > 0) openReview()
}

const openReview = () => {
  currentView.value = 'review'
}

const handleUnmark = (fileHandle) => {
  markedFiles.delete(fileHandle)
}

/** Wraps an operation on the files: one at a time, with the buttons disabled. */
const exclusive = (operation) => async (...args) => {
  if (isBusy.value) return
  isBusy.value = true
  try {
    await operation(...args)
  } finally {
    isBusy.value = false
  }
}

/** Runs the action returned by `prepare` on each file. Returns its results by file, and how many files failed. */
const processFiles = async (fileHandles, prepare) => {
  const done = new Map()
  let failCount = 0
  const action = await prepare().catch((err) => () => { throw err }) // then every file fails

  for (const fileHandle of fileHandles) {
    try {
      done.set(fileHandle, await action(fileHandle))
    } catch (err) {
      console.error('Failed to process:', fileHandle.name, err)
      failCount++
    }
  }
  return { done, failCount }
}

const handleMoveToTrash = exclusive(async () => {
  // Not a copy of the set: a file restored in the meantime is skipped
  const { done: moved, failCount } = await processFiles(markedFiles, async () => createMover(await openTrash(folder)))
  
  // Drop moved files and keep pointing at the same next file
  const movedBefore = files.value.slice(0, currentIndex.value).filter(f => moved.has(f)).length
  files.value = files.value.filter(f => !moved.has(f))
  currentIndex.value -= movedBefore
  moved.forEach((_, f) => markedFiles.delete(f))
  trashFiles.value = [...trashFiles.value, ...moved.values()]

  alert(`Moved ${moved.size} files to trash.${failCount > 0 ? ` Failed: ${failCount}` : ''}`)

  if (failCount > 0) return // failed files stay marked in the review
  currentView.value = 'swiping'
})

const handleRestore = exclusive(async (fileHandles) => {
  const { done: restored, failCount } = await processFiles(fileHandles, () => createMover(folder))
  trashFiles.value = trashFiles.value.filter(f => !restored.has(f))
  if (failCount > 0) alert(`Restored ${restored.size} files. Failed: ${failCount}`)
})

const handleEmptyTrash = exclusive(async () => {
  const fileHandles = trashFiles.value
  const size = formatSize(await totalSize(fileHandles))
  if (!confirm(`Permanently delete ${fileHandles.length} items and free up ${size}? This cannot be undone.`)) return

  const { done: deleted, failCount } = await processFiles(fileHandles, async () => {
    const trash = await openTrash(folder)
    return (fileHandle) => trash.removeEntry(fileHandle.name)
  })
  trashFiles.value = trashFiles.value.filter(f => !deleted.has(f))
  if (failCount > 0) alert(`Deleted ${deleted.size} files. Failed: ${failCount}`)
})
</script>

<template>
  <div class="app-container">
    <!-- Intro -->
    <IntroScreen 
      v-if="isSupported && currentView === 'intro' && !isLoading" 
      :onSelectFolder="handleSelectFolder" 
    />
    <div v-if="isLoading" class="loading">Scanning folder...</div>
    
    <!-- Error -->
    <ErrorModal v-if="!isSupported" />

    <!-- Swiping -->
    <SwipeScreen 
      v-if="currentView === 'swiping' && !isLoading"
      :file="files[currentIndex]"
      :markedCount="markedFiles.size"
      :trashCount="trashFiles.length"
      :onMarkDelete="handleMarkDelete"
      :onKeep="handleKeep"
      :onNext="handleNext"
      :onReview="openReview"
      :onOpenTrash="() => currentView = 'trash'"
      :onSelectFolder="handleSelectFolder"
    />

    <!-- Review -->
    <ReviewScreen
      v-if="currentView === 'review'"
      :markedFiles="markedFiles"
      :isBusy="isBusy"
      :onUnmark="handleUnmark"
      :onMoveToTrash="handleMoveToTrash"
      :onBack="() => currentView = 'swiping'"
    />

    <!-- Trash -->
    <TrashScreen
      v-if="currentView === 'trash'"
      :files="trashFiles"
      :isBusy="isBusy"
      :onRestore="handleRestore"
      :onEmpty="handleEmptyTrash"
      :onBack="() => currentView = 'swiping'"
    />
  </div>
</template>

<style scoped>
.app-container {
  width: 100%;
  height: 100%;
  overflow: hidden;
  position: relative;
}

.loading {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  font-size: 1.5rem;
  color: var(--color-primary);
  animation: pulse 1.5s infinite;
}

@keyframes pulse {
  0% { opacity: 0.6; }
  50% { opacity: 1; }
  100% { opacity: 0.6; }
}
</style>
