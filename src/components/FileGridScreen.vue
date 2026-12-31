<script setup>
import { ref } from 'vue'
import FolderPath from './FolderPath.vue'
import ThumbnailCard from './ThumbnailCard.vue'

defineProps({
  title: String,
  backLabel: String,
  emptyText: String,
  files: Array,
  failedFiles: Set, // the ones to point out, if any
  isBusy: Boolean,
  onRestore: Function,
  onBack: Function
})

const grid = ref(null)

// Not the path: if the trash cannot be read again, there may be both a file that is gone and the one that took its place
const keys = new WeakMap()
const keyOf = (file) => {
  if (!keys.has(file)) keys.set(file, Symbol())
  return keys.get(file)
}
</script>

<template>
  <div class="file-grid-screen">
    <header>
      <button :disabled="isBusy" @click="onBack">← {{ backLabel }}</button>
      <h2>{{ title }}</h2>
    </header>
    
    <div v-if="files.length === 0" class="empty">
      <p>{{ emptyText }}</p>
    </div>

    <div v-else ref="grid" class="grid">
      <div 
        v-for="file in files" 
        :key="keyOf(file)" 
        class="grid-item"
      >
        <div class="tile">
          <ThumbnailCard :fileHandle="file" :scroller="grid" />
          <span v-if="failedFiles?.has(file)" class="failed-sign">Not moved</span>
          <button class="restore-btn" :disabled="isBusy" @click="onRestore(file)">Restore</button>
        </div>
        <FolderPath v-if="file.folder" :folder="file.folder" class="folder" />
      </div>
    </div>

    <footer v-if="files.length > 0">
      <slot></slot>
    </footer>
  </div>
</template>

<style scoped>
.file-grid-screen {
  height: 100%;
  display: flex;
  flex-direction: column;
}

header {
  padding: 1rem;
  display: flex;
  align-items: center;
  gap: 1rem;
  background: var(--color-surface);
}

.grid {
  flex: 1;
  overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  grid-auto-rows: max-content; /* or the rows shrink to fit and overlap */
  gap: 10px;
  padding: 10px;
}

.tile {
  position: relative;
  aspect-ratio: 1;
  border-radius: var(--radius-md);
  overflow: hidden;
}

.failed-sign {
  position: absolute; /* on the left: on the right there is the sign of the videos */
  top: 8px;
  left: 8px;
  padding: 0 0.5rem;
  border-radius: var(--radius-md);
  background: var(--color-danger); /* solid, because under it there can be a photo or the name of the file */
  color: white;
  font-size: 0.8rem;
  font-weight: bold;
}

.folder {
  display: block; /* never cut: it may be all that tells two files apart */
  padding: 4px;
  color: #ccc;
  font-size: 0.8rem;
  line-height: 1.3;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.restore-btn {
  position: absolute;
  bottom: 5px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 0.8rem;
  padding: 0.3rem 0.8rem;
  background: rgba(0,0,0,0.7);
  color: white;
  border: 1px solid white;
}

footer {
  padding: 1rem;
  padding-bottom: calc(1rem + env(safe-area-inset-bottom, 0px));
  background: var(--color-surface);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  text-align: left;
}
</style>
