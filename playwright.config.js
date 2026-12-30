import { defineConfig, devices } from '@playwright/test'

const port = 4173
const baseURL = `http://127.0.0.1:${port}/grimer/`

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 15_000,
  use: {
    baseURL,
    serviceWorkers: 'block', // only e2e/pwa.spec.js needs them, on a site of its own
    trace: 'off', // when needed: npm run e2e -- --trace on
    screenshot: 'only-on-failure'
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } }
  ],
  webServer: {
    // Always a fresh build, so the tests never run on an old one
    command: `npm run build && npm run preview -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL
  }
})
