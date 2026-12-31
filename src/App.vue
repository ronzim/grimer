<script setup>
import { ref, shallowRef, onMounted, reactive, computed, nextTick, watch } from 'vue'
import IntroScreen from './components/IntroScreen.vue'
import ErrorModal from './components/ErrorModal.vue'
import SwipeScreen from './components/SwipeScreen.vue'
import ReviewScreen from './components/ReviewScreen.vue'
import TrashScreen from './components/TrashScreen.vue'
import { describeSkipped, scanDirectory, scanFolder } from './utils/fileScanner'
import { formatSize } from './utils/formatSize'
import { loadSortOrder, readDetails, saveSortOrder, sortByDate } from './utils/photoOrder'
import { applyChoices, loadSession, loadSessionToResume, pendingSaves, saveSession } from './utils/session'
import { createMover, GoneError, listTrash, openTrash, readStamps, readUntouched, stampOf, totalSize, TRASH_FOLDER } from './utils/trash'
import { applyUpdatesWhen } from './utils/pwa'

const isSupported = ref(true)
const currentView = ref('intro') // intro, swiping, review, trash
let folder = null
let folderOrder = null // the order of its photos
let fileDetails = new Map() // name, size and date of its photos, as they were when it was opened
const files = shallowRef([]) // always replaced, never changed in place
const skippedText = ref('') // about its files that cannot be shown
const currentIndex = ref(0) // position in files; files.length means all swiped
const markedFiles = reactive(new Set())
const failedFiles = reactive(new Set()) // the marked ones that could not be moved to the trash
const trashFiles = ref([])
let trashStamps = new Map() // of the files in the trash screen, as they were when it was opened
const isLoading = ref(false)
const isBusy = ref(false) // files are being moved or deleted
const progress = reactive({ action: '', current: 0, total: 0 }) // of the operation on the files; total is 0 when there is none
const isSelecting = ref(false) // from the tap on "Open Folder" or "Resume" until the folder is open
const savedSession = shallowRef() // undefined while it is being read, null when there is none
const sortOrder = ref(loadSortOrder()) // for the next folder: an open one keeps its order

onMounted(() => {
  if (!('showDirectoryPicker' in window)) {
    isSupported.value = false
  }
})

applyUpdatesWhen(computed(() => currentView.value === 'intro' && !isSelecting.value && pendingSaves.value === 0))

watch(sortOrder, saveSortOrder)

loadSession().then((session) => { savedSession.value = session })
setTimeout(() => { savedSession.value ??= null }, 2000) // the first screen does not wait forever: "Resume" can come later

// After every change, and not when the app is closed: a phone may close it without a word
watch([files, currentIndex, () => markedFiles.size], () => {
  const isOver = currentIndex.value >= files.value.length && markedFiles.size === 0
  saveSession(isOver ? null : { folder, sortOrder: folderOrder, judged: describeJudged() })
})

/** The photos judged so far, as they were when the folder was opened: if one changes, its choice is no longer good. */
const describeJudged = () => files.value.slice(0, currentIndex.value)
  .filter((file) => fileDetails.has(file)) // the others could not be recognized
  .map((file) => ({ ...fileDetails.get(file), isMarked: markedFiles.has(file) }))

/** Wraps what opens a folder: one at a time, and if it fails nothing changes. */
const opening = (open) => async () => {
  if (isSelecting.value) return
  isSelecting.value = true
  try {
    await open()
  } catch (err) {
    if (err.name !== 'AbortError') {
      console.error('Error selecting folder:', err)
      alert(err.name === 'NotFoundError' ? 'This folder is no longer there. You can open another one.' : 'Failed to access folder.')
    }
  } finally {
    isLoading.value = false
    isSelecting.value = false
  }
}

const handleSelectFolder = opening(async () => {
  const handle = await window.showDirectoryPicker({ mode: 'readwrite' })
  if (handle.name === TRASH_FOLDER) {
    alert('This is the trash of Grimer. Open the folder that contains it.')
    return
  }
  await openFolder(handle, sortOrder.value, [])
})

const handleResume = opening(async () => {
  let session
  try {
    // Again, because another tab may have changed it. It is quick: the permission needs a tap that has just happened
    session = savedSession.value = await loadSessionToResume()
  } catch (err) {
    console.error('Error reading the session:', err)
    alert('The saved session could not be read. Try again.')
    return
  }
  if (!session) {
    alert('There is nothing to resume any more.')
    return
  }
  if (await session.folder.requestPermission({ mode: 'readwrite' }) !== 'granted') {
    alert('To resume, Grimer needs the permission to edit the files in this folder.')
    return
  }
  const isOpen = await openFolder(session.folder, session.sortOrder, session.judged)
  if (!isOpen) { // no photos are left
    savedSession.value = null
    saveSession(null)
  }
})

/** Shows the folder, starting after the photos already judged. Returns false, and changes nothing, if there is nothing to show. */
const openFolder = async (handle, order, judged) => {
  isLoading.value = true
  const { files: scanned, skipped } = await scanFolder(handle)
  const details = await readDetails(scanned)
  const trashed = await listTrash(handle)
  if (scanned.length === 0 && trashed.length === 0) {
    alert(skipped.size > 0
      ? `There is nothing Grimer can show in this folder. ${describeSkipped(skipped)}.`
      : 'No scanable media found in this folder!')
    return false
  }

  const { files: ordered, judgedCount, marked } = applyChoices(judged, sortByDate(scanned, details, order), details)
  folder = handle
  folderOrder = order
  fileDetails = details
  files.value = ordered
  trashFiles.value = trashed
  skippedText.value = describeSkipped(skipped)
  markedFiles.clear()
  marked.forEach((file) => markedFiles.add(file))
  failedFiles.clear()
  currentIndex.value = judgedCount
  currentView.value = marked.length > 0 && judgedCount === ordered.length ? 'review' : 'swiping'
  return true
}

const handleMarkDelete = (fileHandle) => {
  markedFiles.add(fileHandle)
}

const handleKeep = (fileHandle) => {
  handleUnmark(fileHandle) // the last choice wins
}

const handleNext = () => {
  currentIndex.value++
  if (currentIndex.value >= files.value.length && markedFiles.size > 0) openReview()
}

/** Back to the previous file still in the folder, as if it had never been judged. */
const handleUndo = () => {
  if (currentIndex.value === 0) return
  currentIndex.value--
  handleUnmark(files.value[currentIndex.value])
}

const openReview = () => {
  currentView.value = 'review'
}

const handleUnmark = (fileHandle) => {
  markedFiles.delete(fileHandle)
  failedFiles.delete(fileHandle)
}

/** Reads the trash again from the disk. If it cannot, what is known stays and it returns false. */
const refreshTrash = async () => {
  try {
    const trashed = await listTrash(folder)
    trashStamps = await readStamps(trashed) // before they are shown: what changes later is noticed
    trashFiles.value = trashed
    return true
  } catch (err) {
    console.error('Failed to read the trash:', err)
    return false
  }
}

const handleOpenTrash = async () => {
  isLoading.value = true
  await refreshTrash()
  isLoading.value = false
  currentView.value = 'trash'
}

/**
 * Compares the trash on the disk with the one on screen. Returns what is wrong, or null if it is still the same: same
 * names, and no file replaced.
 */
const findTrashProblem = async () => {
  try {
    const stamps = await readStamps(await listTrash(folder))
    const isUnreadable = ({ name }) => stamps.get(name) === null && trashStamps.get(name) !== null
    if (trashFiles.value.some(isUnreadable)) return 'cannot be read'
    const isSame = stamps.size === trashFiles.value.length &&
      trashFiles.value.every(({ name }) => stamps.has(name) && stamps.get(name) === trashStamps.get(name))
    return isSame ? null : 'has changed'
  } catch (err) {
    console.error('Failed to read the trash:', err)
    return 'cannot be read'
  }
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

/** Runs the action returned by `prepare` on each file, and shows the progress. Returns its results, and the errors, by file. */
const processFiles = async (actionName, fileHandles, prepare) => {
  const done = new Map()
  const errors = new Map()
  const action = await prepare().catch((err) => () => { throw err }) // then every file fails

  let current = 1
  Object.assign(progress, { action: actionName, current, total: [...fileHandles].length })
  const timer = setInterval(() => { progress.current = current }, 100) // not at every file: drawing it takes time too
  for (const fileHandle of fileHandles) {
    try {
      done.set(fileHandle, await action(fileHandle))
    } catch (err) {
      console.error('Failed to process:', fileHandle.name, err)
      errors.set(fileHandle, err)
    }
    current++
  }
  clearInterval(timer)
  progress.total = 0
  return { done, errors }
}

/**
 * Describes how an operation went. A file that was already gone is not a failure, but only the disk can tell: it is
 * so when `isOnDisk`, called with the file, returns false.
 */
const describeResult = (text, errors, isOnDisk) => {
  const goneCount = [...errors].filter(([file, err]) => err instanceof GoneError && !isOnDisk(file)).length
  const failCount = errors.size - goneCount
  return [
    text,
    goneCount > 0 && `${goneCount} ${goneCount === 1 ? 'was' : 'were'} already gone.`,
    failCount > 0 && `Failed: ${failCount}`
  ].filter(Boolean).join(' ')
}

/** Among the files, given with their names, the ones that are no longer in the folder. */
const findGone = async (names) => {
  try {
    const onDisk = new Set((await scanDirectory(folder)).map(f => f.name))
    return [...names.keys()].filter(f => !onDisk.has(names.get(f)))
  } catch (err) {
    console.error('Failed to read the folder:', err)
    return []
  }
}

const handleMoveToTrash = exclusive(async () => {
  const names = new Map([...markedFiles].map(f => [f, f.name])) // now, because move() changes the handles
  // Not a copy of the set: a file restored in the meantime is skipped
  const { done: moved, errors } = await processFiles('Moving', markedFiles, async () => createMover(await openTrash(folder)))
  
  trashFiles.value = [...trashFiles.value, ...moved.values()]
  const gone = new Set(moved.keys())
  if (errors.size > 0) { // a failed file may have been moved all the same: only the disk knows
    await refreshTrash()
    for (const f of await findGone(names)) gone.add(f)
  }

  // Drop the files that are gone and keep pointing at the same next file
  const goneBefore = files.value.slice(0, currentIndex.value).filter(f => gone.has(f)).length
  files.value = files.value.filter(f => !gone.has(f))
  currentIndex.value -= goneBefore
  gone.forEach(handleUnmark)
  errors.forEach((_, f) => { if (!gone.has(f)) failedFiles.add(f) })
  await nextTick() // so it is saved before the message, which may stay open for long

  alert(describeResult(`Moved ${moved.size} files to trash.`, errors, f => !gone.has(f)))

  if (markedFiles.size === 0) currentView.value = 'swiping' // otherwise the failed files stay in the review
})

/** Shows the trash as it is now, and tells how the operation went. */
const showErrorsInTrash = async (text, errors) => {
  const isRead = await refreshTrash()
  const names = new Set(trashFiles.value.map(f => f.name))
  alert(describeResult(text, errors, f => !isRead || names.has(f.name)))
}

const handleRestore = exclusive(async (fileHandles) => {
  const { done: restored, errors } = await processFiles('Restoring', fileHandles, () => createMover(folder))
  trashFiles.value = trashFiles.value.filter(f => !restored.has(f))
  if (errors.size > 0) await showErrorsInTrash(`Restored ${restored.size} files.`, errors)
})

const handleEmptyTrash = exclusive(async () => {
  const fileHandles = trashFiles.value
  const size = formatSize(await totalSize(fileHandles))
  if (!confirm(`Permanently delete ${fileHandles.length} items and free up ${size}? This cannot be undone.`)) return

  // After the confirmation, which may have been open for long: never delete what the user has not seen
  const problem = await findTrashProblem()
  if (problem) {
    await refreshTrash()
    alert(`The trash ${problem}, so nothing was deleted. Check it and try again.`)
    return
  }

  const { done: deleted, errors } = await processFiles('Deleting', fileHandles, async () => {
    const trash = await openTrash(folder)
    return async (fileHandle) => {
      if (stampOf(await readUntouched(fileHandle)) !== trashStamps.get(fileHandle.name)) throw new Error('Replaced in the meantime')
      await trash.removeEntry(fileHandle.name)
    }
  })
  trashFiles.value = trashFiles.value.filter(f => !deleted.has(f))
  if (errors.size > 0) await showErrorsInTrash(`Deleted ${deleted.size} files.`, errors)
})
</script>

<template>
  <div class="app-container">
    <!-- Intro -->
    <IntroScreen 
      v-if="isSupported && currentView === 'intro' && !isLoading && savedSession !== undefined" 
      v-model:sortOrder="sortOrder"
      :session="savedSession"
      :onResume="handleResume"
      :onSelectFolder="handleSelectFolder" 
    />
    <div v-if="isLoading" class="loading">Scanning folder...</div>
    
    <!-- Error -->
    <ErrorModal v-if="!isSupported" />

    <!-- Swiping -->
    <SwipeScreen 
      v-if="currentView === 'swiping' && !isLoading"
      v-model:sortOrder="sortOrder"
      :file="files[currentIndex]"
      :nextFile="files[currentIndex + 1]"
      :index="currentIndex"
      :totalCount="files.length"
      :markedCount="markedFiles.size"
      :trashCount="trashFiles.length"
      :skippedText="skippedText"
      :onMarkDelete="handleMarkDelete"
      :onKeep="handleKeep"
      :onNext="handleNext"
      :onUndo="handleUndo"
      :onReview="openReview"
      :onOpenTrash="handleOpenTrash"
      :onSelectFolder="handleSelectFolder"
    />

    <!-- Review -->
    <ReviewScreen
      v-if="currentView === 'review'"
      :markedFiles="markedFiles"
      :failedFiles="failedFiles"
      :isBusy="isBusy"
      :progress="progress"
      :onUnmark="handleUnmark"
      :onMoveToTrash="handleMoveToTrash"
      :onBack="() => currentView = 'swiping'"
    />

    <!-- Trash -->
    <TrashScreen
      v-if="currentView === 'trash'"
      :files="trashFiles"
      :isBusy="isBusy"
      :progress="progress"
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
