import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'

export default defineConfig([
  globalIgnores(['dist/', 'playwright-report/', 'test-results/']),
  js.configs.recommended,
  pluginVue.configs['flat/recommended-error'],
  pluginVue.configs['no-layout-rules'], // formatting is not linted
  {
    rules: {
      // Conventions the code does not follow, not defects
      'vue/attribute-hyphenation': 'off',
      'vue/require-default-prop': 'off'
    }
  },
  {
    files: ['src/**/*.{js,vue}'],
    languageOptions: { globals: globals.browser }
  },
  {
    files: ['*.config.js'],
    languageOptions: { globals: globals.node }
  },
  {
    // Test code runs in Node, the page.evaluate callbacks run in the browser
    files: ['e2e/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } }
  }
])
