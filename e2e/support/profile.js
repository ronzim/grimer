import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * Fixtures for test.extend(): the test runs in a browser with a profile on the disk, like the one of a user, and not in
 * a private window. It is needed to tap "Resume": in a private window Chrome 153 crashes when it reads a saved folder.
 */
export const inProfile = {
  /** Opens the browser, after closing it if it is already open: what is on the disk stays. Returns its context. */
  openBrowser: async ({ playwright, baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, serviceWorkers }, use) => {
    const profile = await mkdtemp(join(tmpdir(), 'grimer-e2e-'))
    let context
    await use(async () => {
      await context?.close()
      context = await playwright.chromium.launchPersistentContext(profile, {
        baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, serviceWorkers,
        env: { ...process.env, LC_ALL: 'C.UTF-8' } // or, where no language is set, Chromium refuses names like "Città"
      })
      return context
    })
    await context?.close()
    await rm(profile, { recursive: true, force: true })
  },
  context: async ({ openBrowser }, use) => use(await openBrowser())
}
