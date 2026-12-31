<script setup>
// A component of its own, so when it changes only this text is updated, and not a grid of hundreds of cards
defineProps({
  progress: Object // { action, current, total }, for example Moving, 12 and 340
})
</script>

<template>
  {{ progress.action }} {{ progress.current }} of {{ progress.total }}...
</template>
