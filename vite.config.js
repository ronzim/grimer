import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

const base = '/grimer/'

/**
 * Adds to every file of the precache the hash of its content in the build. Right after a deploy the site can still
 * serve an old file: without the hash it would be saved as new, and an old index.html leaves the app blank until the
 * next deploy. With the hash the update fails, the version in use stays, and the browser tries again later.
 */
function addIntegrity({ workbox }) {
  const withIntegrity = (entries) => entries.map((entry) => {
    const content = readFileSync(join(workbox.globDirectory, entry.url))
    return { ...entry, integrity: `sha384-${createHash('sha384').update(content).digest('base64')}` }
  })
  workbox.manifestTransforms = [(entries) => ({ manifest: withIntegrity(entries) })]
  // Web manifest and icons: Workbox adds them after the transforms
  workbox.additionalManifestEntries = withIntegrity(workbox.additionalManifestEntries)
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    VitePWA({
      injectRegister: false, // src/utils/pwa.js does it: the plugin's code can reload the page while choices are in memory
      manifest: {
        id: base,
        name: 'Grimer',
        short_name: 'Grimer',
        description: 'Clean up the photos on your phone, one swipe at a time.',
        lang: 'en',
        start_url: base,
        scope: base,
        display: 'standalone',
        // --color-bg in src/style.css
        theme_color: '#0f0f11',
        background_color: '#0f0f11',
        icons: ['any', 'maskable'].flatMap((purpose) => [192, 512].map((size) => ({
          src: `icon-${purpose}-${size}.png`,
          sizes: `${size}x${size}`,
          type: 'image/png',
          purpose
        })))
      },
      workbox: {
        // A new version serves the next page load at once; src/utils/pwa.js decides when the open page moves to it
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ['**/*.{html,js,css,svg}'] // manifest and icons are added by the plugin
      },
      integration: { beforeBuildServiceWorker: addIntegrity }
    })
  ],
  base,
  build: {
    // Always a single script: the files of the old version are gone while an open page still runs it
    rollupOptions: { output: { inlineDynamicImports: true } }
  },
  test: {
    include: ['src/**/*.test.js'] // e2e/ belongs to Playwright
  }
})
