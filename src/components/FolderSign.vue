<script setup>
import { computed } from 'vue'
import FolderPath from './FolderPath.vue'

const props = defineProps({
  folder: String // path of the subfolder where the file is, for example Trips/Rome
})

const names = computed(() => props.folder.split('/'))
</script>

<template>
  <span class="folder-sign" :title="folder">
    <span v-if="names.length > 1" class="parents"><FolderPath :folder="names.slice(0, -1).join('/')" class="cut" />/</span>
    <bdi class="last">{{ names.at(-1) }}</bdi>
  </span>
</template>

<style scoped>
.folder-sign {
  position: absolute; /* at the top: at the bottom there are the controls of the videos */
  top: 8px;
  left: 8px;
  max-width: calc(100% - 16px);
  box-sizing: border-box;
  padding: 0 0.5rem;
  border-radius: var(--radius-md);
  background: rgba(0,0,0,0.7);
  color: white;
  font-size: 0.8rem;
  display: flex;
  white-space: pre;
  user-select: none; /* a swipe can start on it */
}

/* When there is no room for all of it, the last folder stays whole, because it tells more */
.parents {
  display: flex;
  overflow: hidden;
}

.last {
  flex: none;
  max-width: 100%;
}

.cut,
.last {
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
