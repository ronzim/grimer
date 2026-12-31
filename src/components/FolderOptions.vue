<script setup>
import SortOrderSelect from './SortOrderSelect.vue'

// How the next folder is opened
const sortOrder = defineModel('sortOrder', { type: String, required: true })
const withSubfolders = defineModel('withSubfolders', { type: Boolean, required: true })
</script>

<template>
  <div class="folder-options">
    <SortOrderSelect v-model="sortOrder" />
    <label class="subfolders">
      <input v-model="withSubfolders" type="checkbox">
      Include subfolders
    </label>
  </div>
</template>

<style scoped>
/* One above the other on a phone, side by side where there is room */
.folder-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.75rem 2rem;
}

.subfolders {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0; /* easier to tap */
  color: #888;
  cursor: pointer;
}

.subfolders input {
  width: 1.2rem;
  height: 1.2rem;
  margin: 0;
  accent-color: var(--color-primary);
}
</style>
