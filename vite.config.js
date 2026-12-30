import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

const base = '/grimer/'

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
      }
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
