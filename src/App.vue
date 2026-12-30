<script setup>
import { ref, onMounted, reactive, computed } from 'vue'
import IntroScreen from './components/IntroScreen.vue'
import ErrorModal from './components/ErrorModal.vue'
import SwipeScreen from './components/SwipeScreen.vue'
import ReviewScreen from './components/ReviewScreen.vue'
import { scanDirectory } from './utils/fileScanner'
import { applyUpdatesWhen } from './utils/pwa'

const isSupported = ref(true)
const currentView = ref('intro') // intro, swiping, review
const files = ref([])
const currentIndex = ref(0) // position in files; files.length means all swiped
const markedFiles = reactive(new Set())
const isLoading = ref(false)
const isSelecting = ref(false) // from the tap on "Open Folder" until the folder is open

onMounted(() => {
  if (!('showDirectoryPicker' in window)) {
    isSupported.value = false
  }
})

applyUpdatesWhen(computed(() => currentView.value === 'intro' && !isSelecting.value))

const handleSelectFolder = async () => {
  isSelecting.value = true
  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' })
    isLoading.value = true
    files.value = await scanDirectory(handle)
    isLoading.value = false
    
    if (files.value.length === 0) {
      alert('No scanable media found in this folder!')
      return
    }
    
    markedFiles.clear()
    currentIndex.value = 0
    currentView.value = 'swiping'
  } catch (err) {
    isLoading.value = false
    if (err.name !== 'AbortError') {
      console.error('Error selecting folder:', err)
      alert('Failed to access folder.')
    }
  } finally {
    isSelecting.value = false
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
  if (currentIndex.value >= files.value.length) openReview()
}

const openReview = () => {
  currentView.value = 'review'
}

const handleUnmark = (fileHandle) => {
  markedFiles.delete(fileHandle)
}

const handleConfirmDelete = async () => {
  if (!confirm(`Are you sure you want to delete ${markedFiles.size} items? This cannot be undone.`)) return
  
  const deleted = new Set()
  let failCount = 0
  
  for (const fileHandle of [...markedFiles]) {
    if (!markedFiles.has(fileHandle)) continue // restored in the meantime
    try {
      await fileHandle.remove()
      deleted.add(fileHandle)
    } catch (err) {
      console.error('Failed to delete:', fileHandle.name, err)
      failCount++
    }
  }
  
  // Drop deleted files and keep pointing at the same next file
  const deletedBefore = files.value.slice(0, currentIndex.value).filter(f => deleted.has(f)).length
  files.value = files.value.filter(f => !deleted.has(f))
  currentIndex.value -= deletedBefore
  deleted.forEach(f => markedFiles.delete(f))

  alert(`Deleted ${deleted.size} files.${failCount > 0 ? ` Failed: ${failCount}` : ''}`)

  if (failCount > 0) return // failed files stay marked in the review
  if (currentIndex.value < files.value.length) {
    currentView.value = 'swiping'
  } else {
    currentView.value = 'intro'
    files.value = []
  }
}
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
      v-if="currentView === 'swiping'"
      :file="files[currentIndex]"
      :markedCount="markedFiles.size"
      :onMarkDelete="handleMarkDelete"
      :onKeep="handleKeep"
      :onNext="handleNext"
      :onReview="openReview"
    />

    <!-- Review -->
    <ReviewScreen
      v-if="currentView === 'review'"
      :markedFiles="markedFiles"
      :onUnmark="handleUnmark"
      :onConfirmDelete="handleConfirmDelete"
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
