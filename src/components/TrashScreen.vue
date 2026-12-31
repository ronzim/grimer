<script setup>
import FileGridScreen from './FileGridScreen.vue'
import ProgressText from './ProgressText.vue'

defineProps({
  files: Array,
  isBusy: Boolean,
  progress: Object, // of the restore, or of the deletion; its total is 0 when there is none
  onRestore: Function,
  onEmpty: Function,
  onBack: Function
})
</script>

<template>
  <FileGridScreen
    title="Trash"
    backLabel="Back"
    emptyText="The trash is empty."
    :files="files"
    :isBusy="isBusy"
    :onRestore="(fileHandle) => onRestore([fileHandle])"
    :onBack="onBack"
  >
    <div>
      <p v-if="progress.total > 0"><ProgressText :progress="progress" /></p>
      <p v-else>{{ files.length }} items in the trash</p>
      <small>Space is freed only when you empty the trash.</small>
    </div>
    <div class="actions">
      <button :disabled="isBusy" @click="onRestore(files)">Restore all</button>
      <button class="delete-btn" :disabled="isBusy" @click="onEmpty">Empty trash</button>
    </div>
  </FileGridScreen>
</template>

<style scoped>
.actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  white-space: nowrap;
}

.delete-btn {
  background: var(--color-danger);
  color: white;
  font-weight: bold;
}
</style>
