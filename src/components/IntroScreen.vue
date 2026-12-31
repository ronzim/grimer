<script setup>
import { computed } from 'vue'
import FolderOptions from './FolderOptions.vue'

const props = defineProps({
  session: Object, // the one that can be resumed, or null
  onResume: Function,
  onSelectFolder: Function
})

// For "Open Folder": a session keeps its own
const sortOrder = defineModel('sortOrder', { type: String, required: true })
const withSubfolders = defineModel('withSubfolders', { type: Boolean, required: true })

const markedCount = computed(() => props.session?.judged.filter((photo) => photo.isMarked).length)
</script>

<template>
  <div class="intro-screen">
    <h1>Deleter</h1>
    <p v-if="session">{{ session.judged.length }} swiped so far, {{ markedCount }} marked for deletion.</p>
    <p v-else>Select a folder to start cleaning.</p>
    <div class="actions">
      <button v-if="session" class="primary resume" @click="onResume">Resume {{ session.folderName }}</button>
      <div class="new-folder">
        <FolderOptions v-model:sortOrder="sortOrder" v-model:withSubfolders="withSubfolders" />
        <button :class="{ primary: !session }" @click="onSelectFolder">Open Folder</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.intro-screen {
  --gap: min(2rem, 5vh); /* less on a phone held sideways, or the button would be cut */
  display: flex;
  flex-direction: column;
  gap: var(--gap);
  align-items: center;
  justify-content: center;
  height: 100%;
  box-sizing: border-box;
  padding: 0 1rem;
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

/* "Resume" is above on a phone, and on the left where there is no room above: held sideways */
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gap);
  align-items: center;
  justify-content: center;
  max-width: 100%;
}

.new-folder {
  display: flex;
  flex-direction: column;
  gap: var(--gap);
  align-items: center;
}

/* On a phone held sideways "Resume" is on the left only if the options are narrow, one above the other */
@media (max-height: 400px) {
  p {
    margin: 0;
  }

  .new-folder {
    max-width: 17rem;
  }
}

button {
  font-size: 1.2rem;
  padding: 1rem 2rem;
  border-radius: var(--radius-lg);
}

.primary {
  background: var(--color-primary);
  color: white;
  border: none;
  box-shadow: 0 4px 12px rgba(100, 108, 255, 0.3);
}

.resume {
  max-width: min(100%, 20rem); /* a folder can have a long name */
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
