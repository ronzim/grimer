import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { test as grimerTest } from './grimer'

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json'
}

const readBuild = (file) => readFile(new URL(`../../dist/${file}`, import.meta.url))
const hash = (content) => createHash('sha384').update(content).digest('base64')

/** The `grimer` fixture on a site of its own, with the service worker on. */
export const test = grimerTest.extend({
  serviceWorkers: 'allow',
  // eslint-disable-next-line no-empty-pattern -- Playwright wants the braces
  site: async ({}, use) => {
    const site = new Site()
    await site.start()
    await use(site)
    await site.stop()
  },
  baseURL: ({ site }, use) => use(site.url)
})

/** Serves the build in dist/ like GitHub Pages does, and can publish a new version or disappear. */
class Site {
  #version = 1
  #staleFile
  #activationTime = 0
  #server = createServer((request, response) => this.#respond(request, response))

  async start() {
    await new Promise((resolve) => this.#server.listen(0, '127.0.0.1', resolve))
    this.url = `http://127.0.0.1:${this.#server.address().port}/grimer/`
  }

  /** From now on the site cannot be reached. */
  async stop() {
    if (!this.#server.listening) return
    const closed = new Promise((resolve) => this.#server.close(resolve))
    this.#server.closeAllConnections()
    await closed
  }

  /**
   * Like a deploy: index.html, sw.js, scripts and styles change, and the old scripts and styles are gone.
   * `staleFile` (index.html or sw.js) is still served in the previous version, until completeDeploy().
   * The new service worker takes at least `activationTime` ms to become active, as on a slow phone.
   */
  publishNewVersion({ staleFile, activationTime = 0 } = {}) {
    this.#version++
    this.#staleFile = staleFile
    this.#activationTime = activationTime
  }

  completeDeploy() {
    this.#staleFile = undefined
  }

  async #respond(request, response) {
    const { pathname } = new URL(request.url, this.url)
    const path = pathname.replace(/^\/grimer\//, '') || 'index.html'
    const file = path.replace(`-v${this.#version}.`, '.')
    try {
      if (path.startsWith('assets/') && file === path) throw new Error('File of another version')
      const content = await this.#read(file, file === this.#staleFile ? this.#version - 1 : this.#version)
      response.writeHead(200, { 'Content-Type': TYPES[extname(file)] }).end(content)
    } catch {
      response.writeHead(404).end()
    }
  }

  async #read(file, version) {
    const content = await readBuild(file)
    if (!['index.html', 'sw.js'].includes(file)) return content
    const text = content.toString()
      .replace('<html', `<html data-version="${version}"`)
      .replace(/(assets\/[^"]+)(\.\w+")/g, `$1-v${version}$2`)
      .replaceAll('revision:"', `revision:"v${version}-`)
    if (file === 'index.html') return text
    return `${text.replace(hash(await readBuild('index.html')), hash(await this.#read('index.html', version)))}
      self.addEventListener('activate', (event) => {
        event.waitUntil(new Promise((resolve) => setTimeout(resolve, ${this.#activationTime})))
      })`
  }
}
