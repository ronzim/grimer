import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  base: '/grimer/',
  test: {
    include: ['src/**/*.test.js'] // e2e/ belongs to Playwright
  }
})
