<script setup>
import { SORT_ORDERS } from '../utils/photoOrder'

const sortOrder = defineModel({ type: String, required: true })
</script>

<template>
  <label>
    Photo order
    <select v-model="sortOrder">
      <option v-for="(label, value) in SORT_ORDERS" :key="value" :value="value">{{ label }}</option>
    </select>
  </label>
</template>

<style scoped>
label {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  color: #888;
}

select {
  border-radius: 8px;
  border: 1px solid transparent;
  padding: 0.6em 0.8em;
  font: inherit;
  font-weight: 500;
  background-color: var(--color-surface);
  color: var(--color-text);
  cursor: pointer;
}
</style>
