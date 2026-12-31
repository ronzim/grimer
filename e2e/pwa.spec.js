import { expect } from './support/grimer'
import { inProfile } from './support/profile'
import { test } from './support/site'

const expectVersion = (page, version) => expect(page.locator('html')).toHaveAttribute('data-version', String(version))

/** Waits until the files are saved for offline use and the page is in the hands of the service worker. */
const waitUntilOfflineReady = (page) => page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')

/** The user comes back to the app after a while: this is when it looks for a new version. */
const returnToApp = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

/** Resolves when the next update ends: the new version is active, or it has been discarded. The page may still run the old one. */
const updateEnded = (page) => page.evaluate(async () => {
  const registration = await navigator.serviceWorker.getRegistration()
  await new Promise((resolve) => {
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing
      worker.addEventListener('statechange', () => {
        if (['activated', 'redundant'].includes(worker.state)) resolve()
      })
    })
  })
})

/** Resolves when the next new version starts to serve the page. It is not active yet. */
const newVersionTakesOver = (page) => page.evaluate(() => new Promise((resolve) => {
  navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true })
}))

/** A tap that does not wait for a page load in progress, as tap() does. */
async function tapAtOnce(grimer, button) {
  const { x, y, width, height } = await button.boundingBox()
  await grimer.touch('touchStart', [x + width / 2, y + height / 2])
  await grimer.touch('touchEnd')
}

/** Counts the times the page is loaded from now on. */
function countLoads(page) {
  const loads = { count: 0 }
  page.on('load', () => loads.count++)
  return loads
}

test('manifest, icons and service worker are valid', async ({ page, site }) => {
  await page.goto('')
  await waitUntilOfflineReady(page)

  const manifestUrl = await page.locator('link[rel=manifest]').evaluate((link) => link.href)
  const manifest = await (await page.request.get(manifestUrl)).json()
  expect(manifest).toMatchObject({ name: 'Grimer', start_url: '/grimer/', scope: '/grimer/', display: 'standalone' })

  const background = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-bg'))
  expect([manifest.theme_color, manifest.background_color]).toEqual([background, background])

  expect(manifest.icons.map((icon) => `${icon.purpose} ${icon.sizes}`).sort())
    .toEqual(['any 192x192', 'any 512x512', 'maskable 192x192', 'maskable 512x512'])
  for (const { src, sizes, type } of manifest.icons) {
    const icon = await page.evaluate(async (url) => {
      const blob = await (await fetch(url)).blob()
      const { width, height } = await createImageBitmap(blob)
      return { type: blob.type, sizes: `${width}x${height}` }
    }, new URL(src, manifestUrl).href)
    expect(icon).toEqual({ type, sizes })
  }

  const registrations = await page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistrations()).map(({ scope, active }) => ({ scope, script: active.scriptURL })))
  expect(registrations).toEqual([{ scope: site.url, script: `${site.url}sw.js` }])

  // Every file saved for offline use is checked against the build
  const savedFiles = (await (await page.request.get('sw.js')).text()).match(/{[^{}]*\burl:"[^{}]*}/g)
  expect(savedFiles.filter((file) => !/integrity:"sha384-[^"]{64}"/.test(file))).toEqual([])
  for (const file of ['index.html', 'manifest.webmanifest', ...manifest.icons.map((icon) => icon.src)]) {
    expect(savedFiles).toContainEqual(expect.stringContaining(`url:"${file}"`))
  }
})

test('Chrome accepts to install it', async ({ playwright, site }) => {
  // The browser of the other tests is a lighter one that never reports these errors, and a private window cannot install
  const context = await playwright.chromium.launchPersistentContext('', { channel: 'chromium' })
  const page = await context.newPage()
  await page.goto(site.url)
  const cdp = await context.newCDPSession(page)
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  expect(installabilityErrors).toEqual([])
  await context.close()
})

test('after the first visit it works without network', async ({ page, site, grimer }) => {
  await page.goto('')
  await waitUntilOfflineReady(page)
  await site.stop()

  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  const removed = await grimer.swipeRight()
  const kept = [await grimer.swipeLeft(), await grimer.tapKeep()]
  expect(await grimer.reviewNames()).toEqual([removed])
  await grimer.moveToTrashButton.tap()
  await expect(grimer.trashButton).toBeVisible()
  expect(await grimer.filesOnDisk()).toEqual(kept.sort())
  expect(Object.keys(await grimer.trashOnDisk())).toEqual([removed])
})

test('a new version found while choosing waits for the next start, and the choices stay', async ({ page, site, grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
  await waitUntilOfflineReady(page)
  const loads = countLoads(page)
  const removed = [await grimer.tapDelete()]
  await grimer.tapKeep()

  const ended = updateEnded(page)
  site.publishNewVersion()
  await returnToApp(page)
  await ended

  removed.push(await grimer.tapDelete())
  await grimer.reviewButton.tap()
  expect(await grimer.reviewNames()).toEqual(removed)
  await grimer.backButton.tap()
  await grimer.tapKeep()
  expect(await grimer.reviewNames()).toEqual(removed)
  expect(loads.count).toBe(0)
  await expectVersion(page, 1)

  await page.goto('')
  await expectVersion(page, 2)
  await expect(grimer.openFolderButton).toBeVisible()
})

test('a new version found while in the trash waits too', async ({ page, site, grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  await waitUntilOfflineReady(page)
  const loads = countLoads(page)
  const [trashed, marked] = [await grimer.tapDelete(), await grimer.photoName()]
  await grimer.reviewButton.tap()
  await grimer.moveToTrashButton.tap()
  expect(await grimer.tapDelete()).toBe(marked)
  await grimer.trashButton.tap()
  expect(await grimer.trashNames()).toEqual([trashed])

  const ended = updateEnded(page)
  site.publishNewVersion()
  await returnToApp(page)
  await ended
  await page.waitForTimeout(300) // a wrong reload would happen now
  expect(loads.count).toBe(0)
  await expect(grimer.trashTitle).toBeVisible()

  await grimer.leaveTrashButton.tap()
  await grimer.reviewButton.tap()
  expect(await grimer.reviewNames()).toEqual([marked])
  expect(loads.count).toBe(0)
  await expectVersion(page, 1)
})

test('another tab that moves to the new version does not touch the choices of this one', async ({ page, site, grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  await waitUntilOfflineReady(page)
  const loads = countLoads(page)
  const removed = [await grimer.tapDelete()]

  const ended = updateEnded(page)
  site.publishNewVersion()
  const otherTab = await page.context().newPage()
  await otherTab.goto('')
  await expectVersion(otherTab, 2)
  await ended
  await page.bringToFront()

  removed.push(await grimer.tapDelete())
  await grimer.tapKeep()
  expect(await grimer.reviewNames()).toEqual(removed)
  expect(loads.count).toBe(0)
  await expectVersion(page, 1)
})

test('on the first screen a new version is applied by itself, once', async ({ page, site, grimer }) => {
  await page.goto('')
  const loads = countLoads(page)
  await waitUntilOfflineReady(page)
  expect(loads.count).toBe(0) // the first service worker is not a new version

  site.publishNewVersion()
  await returnToApp(page)
  await expectVersion(page, 2)
  await expect(grimer.openFolderButton).toBeVisible()
  await returnToApp(page)
  await waitUntilOfflineReady(page)
  expect(loads.count).toBe(1)
})

test('a new version found while picking a folder is applied when the first screen is back', async ({ page, site, grimer }) => {
  await page.goto('')
  await waitUntilOfflineReady(page)
  const loads = countLoads(page)
  await page.evaluate(() => {
    window.showDirectoryPicker = () => new Promise((_, reject) => {
      window.cancelPicker = () => reject(new DOMException('Cancelled by the user', 'AbortError'))
    })
  })
  await grimer.openFolderButton.tap()
  await page.waitForFunction(() => window.cancelPicker)

  const ended = updateEnded(page)
  site.publishNewVersion()
  await returnToApp(page)
  await ended
  await page.waitForTimeout(300) // a wrong reload would happen now
  expect(loads.count).toBe(0)

  await page.evaluate(() => window.cancelPicker())
  await expectVersion(page, 2)
})

test.extend(inProfile)('a new version found while resuming waits: for the permission, and for what is being saved', async ({ page, site, grimer }) => {
  await grimer.open(['1.jpg'])
  await grimer.tapDelete()
  await expect(grimer.reviewTitle).toBeVisible()
  await page.goto('')
  await waitUntilOfflineReady(page)
  await grimer.removePhoto('1.jpg')
  const loads = countLoads(page)
  await page.evaluate(() => {
    FileSystemHandle.prototype.requestPermission = () => new Promise((resolve) => { window.grantPermission = () => resolve('granted') })
  })
  await grimer.resumeButton.tap()
  await page.waitForFunction(() => window.grantPermission)

  const ended = updateEnded(page)
  site.publishNewVersion()
  await returnToApp(page)
  await ended
  await page.waitForTimeout(300) // a wrong reload would happen now
  expect(loads.count).toBe(0)

  // The folder is empty: the first screen is back, but the session is still to be deleted
  const release = await page.evaluateHandle(() => {
    let isReleased = false
    const { clear } = IDBObjectStore.prototype
    IDBObjectStore.prototype.clear = function () {
      const keepBusy = () => { if (!isReleased) this.count().onsuccess = keepBusy }
      keepBusy()
      this.transaction.commit = () => {} // it ends by itself when it has nothing more to do
      return clear.call(this)
    }
    return () => { isReleased = true }
  })
  await page.evaluate(() => window.grantPermission())
  await expect.poll(() => grimer.dialogs).toEqual(['No scanable media found in this folder!'])
  await expect(grimer.openFolderButton).toBeVisible()
  await page.waitForTimeout(300)
  expect(loads.count).toBe(0)

  await release.evaluate((release) => release())
  await expectVersion(page, 2)
  await expect(grimer.openFolderButton).toBeVisible()
  await expect(grimer.resumeButton).toBeHidden()
})

test('a folder opened while a new version is taking over stays open, with its choices', async ({ page, site, grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  await waitUntilOfflineReady(page)
  await page.goto('') // first screen again: the photos are on the disk
  const loads = countLoads(page)

  const takenOver = newVersionTakesOver(page)
  site.publishNewVersion({ activationTime: 1000 })
  await returnToApp(page)
  await takenOver
  await tapAtOnce(grimer, grimer.openFolderButton)
  await expect(grimer.deleteButton).toBeEnabled() // the photo has been drawn
  const removed = [await grimer.photoName()]
  await tapAtOnce(grimer, grimer.deleteButton)
  await expect(grimer.reviewButton).toBeVisible()

  await waitUntilOfflineReady(page) // the new version is active
  await page.waitForTimeout(300) // a wrong reload would happen now
  expect(loads.count).toBe(0)
  removed.push(await grimer.tapDelete())
  await grimer.tapKeep()
  expect(await grimer.reviewNames()).toEqual(removed)
  await expectVersion(page, 1)
})

test('an update with an old index.html is refused: the app still starts, and is updated later', async ({ page, site, grimer }) => {
  await grimer.open(['1.jpg'])
  await waitUntilOfflineReady(page)

  const ended = updateEnded(page)
  site.publishNewVersion({ staleFile: 'index.html' })
  await returnToApp(page)
  await ended
  await page.goto('')
  await expect(grimer.openFolderButton).toBeVisible()
  await expectVersion(page, 1)

  site.completeDeploy()
  await returnToApp(page)
  await expectVersion(page, 2)
  await expect(grimer.openFolderButton).toBeVisible()
})

test('a first visit in the middle of a deploy works, and offline use is ready from the next one', async ({ page, site, grimer }) => {
  site.publishNewVersion({ staleFile: 'sw.js' })
  await grimer.open(['1.jpg', '2.jpg'])
  const removed = await grimer.tapDelete()
  await grimer.tapKeep()
  expect(await grimer.reviewNames()).toEqual([removed])
  await page.waitForFunction(async () => !(await navigator.serviceWorker.getRegistration()))

  site.completeDeploy()
  await page.goto('')
  await waitUntilOfflineReady(page)
  await site.stop()
  await page.goto('')
  await expect(grimer.openFolderButton).toBeVisible()
  await expectVersion(page, 2)
})
