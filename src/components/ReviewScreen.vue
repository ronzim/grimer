<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import FileGridScreen from './FileGridScreen.vue'
import ProgressText from './ProgressText.vue'
import { formatSize } from '../utils/formatSize'
import { totalSize } from '../utils/trash'

const props = defineProps({
  markedFiles: Set,
  failedFiles: Set, // the marked ones that could not be moved
  isBusy: Boolean,
  progress: Object, // of the move; its total is 0 when there is none
  onUnmark: Function,
  onMoveToTrash: Function,
  onBack: Function
})

const markedArray = computed(() => Array.from(props.markedFiles))

const size = ref(null) // in bytes; null while it is being calculated
watch(markedArray, async (files, _, onCleanup) => {
  let isSuperseded = false
  onCleanup(() => { isSuperseded = true })

  size.value = null
  const total = await totalSize(files)
  if (!isSuperseded) size.value = total
}, { immediate: true })

// The review opens by itself after the last choice, and "Move to trash" can appear right under the finger:
// the next tap of someone going fast must not confirm a review they have not seen
const CONFIRM_DELAY = 600 // ms
const isReady = ref(false)
let timer
onMounted(() => { timer = setTimeout(() => { isReady.value = true }, CONFIRM_DELAY) })
onUnmounted(() => clearTimeout(timer))
</script>

<template>
  <FileGridScreen
    title="Review Deletions"
    backLabel="Back to Swipe"
    emptyText="No files marked for deletion."
    :files="markedArray"
    :failedFiles="failedFiles"
    :isBusy="isBusy"
    :onRestore="onUnmark"
    :onBack="onBack"
  >
    <div>
      <p v-if="progress.total > 0"><ProgressText :progress="progress" /></p>
      <p v-else>{{ markedArray.length }} {{ markedArray.length === 1 ? 'item' : 'items' }} selected<template v-if="size !== null">, {{ formatSize(size) }}</template></p>
      <small>You can restore them from the trash. Space is freed only when you empty it.</small>
    </div>
    <button class="delete-btn" :disabled="isBusy || !isReady" @click="onMoveToTrash">
      {{ isBusy ? 'Moving...' : 'Move to trash' }}
    </button>
  </FileGridScreen>
</template>

<style scoped>
.delete-btn {
  background: var(--color-danger);
  color: white;
  font-weight: bold;
  white-space: nowrap;
}
</style>
