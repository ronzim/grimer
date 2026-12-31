<script setup>
defineProps({
  folder: String // path of the subfolder where the file is, for example Trips/Rome
})
</script>

<template>
  <span class="folder-sign" :title="folder"><bdi>{{ folder }}</bdi></span>
</template>

<style scoped>
.folder-sign {
  position: absolute; /* on the left: on the right there is the sign of the videos, and at the bottom their controls */
  top: 8px;
  left: 8px;
  max-width: calc(100% - 48px);
  box-sizing: border-box;
  padding: 0 0.5rem;
  border-radius: var(--radius-md);
  background: rgba(0,0,0,0.7);
  color: white;
  font-size: 0.8rem;
  /* A long path is cut at the beginning, because the last folder tells more */
  direction: rtl;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  user-select: none; /* a swipe can start on it */
}
</style>
