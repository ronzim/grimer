# Grimer

A browser-based media cleaner that lets you swipe through the files in a local folder — swipe right to mark for deletion, swipe left to keep — then review the unwanted ones and move them to a trash you can restore from.

## How it works

1. **Open a folder** — click *Open Folder* and grant read/write access to a local directory via the browser's [File System Access API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API). *Photo order* decides whether the newest or the oldest files come first, and *Include subfolders* whether the ones in its subfolders are shown too.
2. **Swipe** — media files are shown one at a time as cards:
   - Swipe / drag **right** (or click *Delete*) to mark a file for deletion.
   - Swipe / drag **left** (or click *Keep*) to keep the file.
   - *Undo* goes back to the previous file and takes away the choice you made, one step at a time up to the first file.
   - A counter such as *12 / 340* tells where you are.
3. **Review** — once all files have been swiped, or whenever you like, a grid shows every file marked for deletion, and how much space they take. You can restore individual files before committing.
4. **Move to trash** — the marked files are moved to the trash. Nothing is deleted yet, and no space is freed.
5. **Trash** — open it with *Trash (N)*, while swiping or at the end of the folder. You can restore one file or all of them, or empty the trash: only this deletes the files permanently and frees up space.

### Subfolders

Without *Include subfolders* only the files directly in the folder you open are shown. With it Grimer also looks in the subfolders, at every level, and shows where each file comes from, also in the review and in the trash. Only while swiping a long path is shortened. The choice is for the next folder you open, on the first screen or at the end of a folder, and it is remembered.

- Two files with the same name in different folders are two files: a choice is only about the one you see.
- Hidden folders (`.thumbnails`, for example) and the trash of a subfolder are never shown nor touched.
- A subfolder that cannot be read is skipped, and a message says which one.

### Picking up where you left off

Every choice is saved as you make it. If the page is reloaded, or the phone closes Grimer, the first screen offers *Resume*: the browser asks for the permission to the folder again, then you are back at the same photo, with the same files marked.

- A choice is kept only if the file is still the same: same subfolder, name, size and modification date. Files that are new, or have changed in the meantime, are never marked and are shown with the ones left.
- Only the last folder is remembered. *Open Folder* starts from the beginning and takes its place, even if you choose the same folder. When every file has been swiped and none is marked there is nothing left to resume.
- The subfolders are included, or not, as when the folder was opened.
- What is saved is the list of the files already swiped (subfolder, name, size, date and choice) and a reference to the folder. It stays in the browser, on your device, and clearing the browser data deletes it.
- If the browser cannot save it, for example because the disk is full, everything else works as usual.
- In an Incognito window do not use *Resume*: Chrome 153 crashes when it reads a saved folder there.

### The order of the photos

Files are sorted by modification date, so similar shots come one after the other, and the order is the same every time you open the folder. The newest come first, unless you choose *Oldest first*, on the first screen or at the end of a folder. The choice is remembered.

- Files with the same date are sorted by subfolder and name, with `photo 2.jpg` before `photo 10.jpg`.
- A file whose date cannot be read is shown at the end.
- The date is the one of the file, not the one written inside the photo by the camera. It is usually the same, but copying or editing a photo can change it. This includes the photos that Grimer itself has to copy to or from the trash (see below).

### The trash

The trash is a subfolder named `_Grimer trash` inside the folder you opened. It is created the first time it is needed, it is still there when you open the same folder again, and its files are never shown while swiping.

- It has the same subfolders as the folder: `Trips/photo.jpg` goes in `_Grimer trash/Trips/photo.jpg`, so it can be restored in `Trips`. If `Trips` is no longer there, it is created again.
- *Trash* always shows all the files in it, also without *Include subfolders*. Each folder you open has its own trash: the one of a subfolder is there when you open that subfolder.
- The subfolders of the trash are removed when they are empty. Yours never are.
- If one of them cannot be read the folder is not opened, and a message says which one.
- Files are never overwritten: if the name is already in use, the file becomes `photo (1).jpg`, both in the trash and when it is restored.
- Where the browser cannot move files, Grimer copies them, compares the copy with the original and only then removes the original. The content is the same, but the modification date changes, and there must be enough free space for the copy.
- If a file cannot be moved it stays where it is, and in the review with the sign *Not moved*: *Move to trash* tries again. A file that another app has already removed is not an error, and the final message says so.
- If you close Grimer while it is copying a file, an empty file or a second copy may be left behind, in the trash or, during a restore, in your folder. The photo is not lost: it is still where it was, and you can delete the empty file. If you do not, the photo is restored as `photo (1).jpg`, because the empty file has taken its name.
- A `.nomedia` file in the trash asks the Android gallery not to show its photos.

## Supported file types

| Type   | Extensions                        |
|--------|-----------------------------------|
| Image  | `.jpg` `.jpeg` `.jfif` `.png` `.apng` `.gif` `.webp` `.avif` `.bmp` `.jxl` `.mpo` |
| Video  | `.mp4` `.m4v` `.mov` `.webm` `.mkv` `.3gp` `.3gpp` `.3g2` |

Whether a file can be opened also depends on the browser and on the device: `.jxl` needs a recent browser, and a video needs the right codec. When it cannot, or when the file is damaged, its name and size are shown with *Preview not available*. You can still keep it or delete it.

**HEIC and HEIF photos are not supported**, because Chromium-based browsers cannot show them, and Grimer does not convert them. The same goes for `.tiff`, for raw photos such as `.dng`, and for videos such as `.avi`, `.wmv` and `.mpg`. These files are never shown, marked or moved. Grimer tells how many there are, for example *Skipped 12 files: 10 HEIC, 2 DNG*, while you swipe and at the end of the folder. Documents and hidden files are not counted.

## Browser requirements

The File System Access API is required. It is supported in Chromium-based browsers (Chrome, Edge, Opera) version 86 and later. Firefox and Safari do **not** support this API; the app will display an error message on unsupported browsers.

## Install it

Grimer can be installed like an app, and after the first visit it works without a network connection. Your files never leave the device either way.

- **Android** — open Grimer in Chrome, then ⋮ → *Add to Home screen* → *Install*.
- **Desktop** — open it in Chrome or Edge and click the install icon in the address bar.

New versions are downloaded in the background. They are applied on the first screen or the next time you open the app, never while you are choosing or reviewing.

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
