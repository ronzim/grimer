<script setup>
import SortOrderSelect from './SortOrderSelect.vue'

defineProps({
  onSelectFolder: Function
})

const sortOrder = defineModel('sortOrder', { type: String, required: true })
</script>

<template>
  <div class="intro-screen">
    <h1>Deleter</h1>
    <p>Select a folder to start cleaning.</p>
    <SortOrderSelect v-model="sortOrder" />
    <button @click="onSelectFolder">Open Folder</button>
  </div>
</template>

<style scoped>
.intro-screen {
  display: flex;
  flex-direction: column;
  gap: min(2rem, 5vh); /* less on a phone held sideways, or the button would be cut */
  align-items: center;
  justify-content: center;
  height: 100%;
}

h1 {
  font-size: 3rem;
  margin: 0;
  background: linear-gradient(135deg, #646cff 0%, #a464ff 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

p {
  font-size: 1.2rem;
  color: #888;
}

button {
  font-size: 1.2rem;
  padding: 1rem 2rem;
  border-radius: var(--radius-lg);
  background: var(--color-primary);
  color: white;
  border: none;
  box-shadow: 0 4px 12px rgba(100, 108, 255, 0.3);
}
</style>
