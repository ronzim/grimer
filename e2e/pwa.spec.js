import { expect } from './support/grimer'
import { test } from './support/site'

const expectVersion = (page, version) => expect(page.locator('html')).toHaveAttribute('data-version', String(version))

/** Waits until the files are saved for offline use and the page is in the hands of the service worker. */
const waitUntilOfflineReady = (page) => page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')

/** The user comes back to the app after a while: this is when it looks for a new version. */
const returnToApp = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

/** Resolves when a new version has been downloaded and serves the page. The page itself may still run the old one. */
const newVersionInCharge = (page) => page.evaluate(() => new Promise((resolve) => {
  navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true })
}))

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
  await grimer.deleteForeverButton.tap()
  await expect(grimer.openFolderButton).toBeVisible()
  expect(await grimer.filesOnDisk()).toEqual(kept.sort())
})

test('a new version found while choosing waits for the next start, and the choices stay', async ({ page, site, grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
  await waitUntilOfflineReady(page)
  const loads = countLoads(page)
  const removed = [await grimer.tapDelete()]
  await grimer.tapKeep()

  const updated = newVersionInCharge(page)
  site.publishNewVersion()
  await returnToApp(page)
  await updated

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

test('another tab that moves to the new version does not touch the choices of this one', async ({ page, site, grimer }) => {
  await grimer.open(['1.jpg', '2.jpg', '3.jpg'])
  await waitUntilOfflineReady(page)
  const loads = countLoads(page)
  const removed = [await grimer.tapDelete()]

  const updated = newVersionInCharge(page)
  site.publishNewVersion()
  const otherTab = await page.context().newPage()
  await otherTab.goto('')
  await expectVersion(otherTab, 2)
  await updated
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

  const updated = newVersionInCharge(page)
  site.publishNewVersion()
  await returnToApp(page)
  await updated
  await page.waitForTimeout(300) // a wrong reload would happen now
  expect(loads.count).toBe(0)

  await page.evaluate(() => window.cancelPicker())
  await expectVersion(page, 2)
})
