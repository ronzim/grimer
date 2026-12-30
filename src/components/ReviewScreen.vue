<script setup>
import { computed } from 'vue'
import FileGridScreen from './FileGridScreen.vue'

const props = defineProps({
  markedFiles: Set,
  isBusy: Boolean,
  onUnmark: Function,
  onMoveToTrash: Function,
  onBack: Function
})

const markedArray = computed(() => Array.from(props.markedFiles))

</script>

<template>
  <FileGridScreen
    title="Review Deletions"
    backLabel="Back to Swipe"
    emptyText="No files marked for deletion."
    :files="markedArray"
    :isBusy="isBusy"
    :onRestore="onUnmark"
    :onBack="onBack"
  >
    <div>
      <p>{{ markedArray.length }} items selected</p>
      <small>You can restore them from the trash. Space is freed only when you empty it.</small>
    </div>
    <button class="delete-btn" :disabled="isBusy" @click="onMoveToTrash">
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
