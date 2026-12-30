import { ref, watch } from 'vue'

/**
 * Makes the app work offline and keeps it up to date.
 * A new version is downloaded in the background and is there from the next start. The page that is already open
 * reloads to use it only while `isSafe` (a ref) is true: the choices are only in memory, and a reload loses them.
 */
export function applyUpdatesWhen(isSafe) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const { serviceWorker } = navigator
  const isOutdated = ref(false) // this page still runs the old version
  let hasController = Boolean(serviceWorker.controller)

  watch(() => isOutdated.value && isSafe.value, (canReload) => {
    if (canReload) location.reload()
  })

  // It fires in every open tab, whichever one found the new version
  serviceWorker.addEventListener('controllerchange', () => {
    isOutdated.value = hasController // on the first visit there was no old version
    hasController = true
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
