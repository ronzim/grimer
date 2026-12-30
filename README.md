# Grimer

A browser-based media cleaner that lets you swipe through the files in a local folder — swipe right to mark for deletion, swipe left to keep — then review and permanently delete the unwanted ones.

## How it works

1. **Open a folder** — click *Open Folder* and grant read/write access to a local directory via the browser's [File System Access API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API).
2. **Swipe** — media files are shown one at a time as cards:
   - Swipe / drag **right** (or click *Delete*) to mark a file for deletion.
   - Swipe / drag **left** (or click *Keep*) to keep the file.
3. **Review** — once all files have been swiped, a grid shows every file marked for deletion. You can restore individual files before committing.
4. **Delete** — confirm to permanently remove the marked files from disk.

## Supported file types

| Type   | Extensions                        |
|--------|-----------------------------------|
| Image  | `.jpg` `.jpeg` `.png` `.gif` `.webp` |
| Video  | `.mp4` `.mov` `.webm` `.mkv`      |

## Browser requirements

The File System Access API is required. It is supported in Chromium-based browsers (Chrome, Edge, Opera) version 86 and later. Firefox and Safari do **not** support this API; the app will display an error message on unsupported browsers.

## Install it

Grimer can be installed like an app, and after the first visit it works without a network connection. Your files never leave the device either way.

- **Android** — open Grimer in Chrome, then ⋮ → *Add to Home screen* → *Install*.
- **Desktop** — open it in Chrome or Edge and click the install icon in the address bar.

New versions are downloaded in the background. They are applied on the first screen or the next time you open the app, never while you are choosing or reviewing: the choices would be lost.

## Development

```bash
npm install
npm run dev
```

### Build for production

```bash
npm run build
npm run preview
```

### Checks

```bash
npm run lint         # ESLint
npm test -- --run    # unit tests (Vitest); without `-- --run` it keeps watching
npm run e2e          # end-to-end tests (Playwright, phone-sized Chromium)
```

The end-to-end tests build the app by themselves and use a real folder in the browser's private file system, so deletions are real but never touch your files. The first time, download the browser with `npx playwright install chromium`.

The same checks run on GitHub Actions for every pull request and every push to `main`.

## Tech stack

- [Vue 3](https://vuejs.org/) (`<script setup>` SFCs)
- [Vite](https://vitejs.dev/), with [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) for installation and offline use
- [ESLint](https://eslint.org/), [Vitest](https://vitest.dev/) and [Playwright](https://playwright.dev/) for the checks
