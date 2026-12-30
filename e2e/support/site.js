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

  /** Like a deploy: index.html, scripts and styles change, and the old scripts and styles are gone. */
  publishNewVersion() {
    this.#version++
  }

  async #respond(request, response) {
    const { pathname } = new URL(request.url, this.url)
    const path = pathname.replace(/^\/grimer\//, '') || 'index.html'
    const file = path.replace(`-v${this.#version}.`, '.')
    try {
      if (path.startsWith('assets/') && file === path) throw new Error('File of another version')
      let content = await readFile(new URL(`../../dist/${file}`, import.meta.url))
      if (['index.html', 'sw.js'].includes(file)) content = this.#withVersion(content.toString())
      response.writeHead(200, { 'Content-Type': TYPES[extname(file)] }).end(content)
    } catch {
      response.writeHead(404).end()
    }
  }

  #withVersion(text) {
    return text
      .replace('<html', `<html data-version="${this.#version}"`)
      .replace(/(assets\/[^"]+)(\.\w+")/g, `$1-v${this.#version}$2`)
      .replaceAll('revision:"', `revision:"v${this.#version}-`)
  }
}
