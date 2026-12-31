import { ref, watch } from 'vue'

/**
 * Makes the app work offline and keeps it up to date.
 * A new version is downloaded in the background and is there from the next start. The page that is already open
 * reloads to use it only while `isSafe` (a ref) is true: a reload in the middle would send the user back to the first
 * screen, and lose what is not saved yet.
 */
export function applyUpdatesWhen(isSafe) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const { serviceWorker } = navigator
  const isOutdated = ref(false) // this page runs the old version, and the new one is ready
  let versions = serviceWorker.controller ? 1 : 0 // that have served this page

  watch(() => isOutdated.value && isSafe.value, (canReload) => {
    if (canReload) location.reload()
  })

  // A new version takes over while it is still activating. A reload would wait for it, for a second or more, and in
  // the meantime the user could open a folder and start choosing: ask for it only when it can happen at once.
  const check = () => {
    isOutdated.value = versions > 1 && serviceWorker.controller?.state === 'activated'
  }

  // It fires in every open tab, whichever one found the new version
  serviceWorker.addEventListener('controllerchange', () => {
    versions++
    serviceWorker.controller?.addEventListener('statechange', check)
    check()
  })

  serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
    .catch((err) => console.warn('Offline use is not available:', err))

  // By itself the browser looks for a new version only on page load, but an installed app can stay open for days
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return
    const registration = await serviceWorker.getRegistration()
    registration?.update().catch(() => {}) // offline: next time
  })
}
