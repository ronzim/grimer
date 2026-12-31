<script setup>
// Each name is on its own: or two different paths could look the same, with one name in Arabic and one that is a year
defineProps({
  folder: String // path of a subfolder, for example Trips/Rome
})
</script>

<template>
  <span class="folder-path"><template v-for="(name, i) in folder.split('/')" :key="i">{{ i > 0 ? '/' : '' }}<bdi>{{ name }}</bdi></template></span>
</template>
