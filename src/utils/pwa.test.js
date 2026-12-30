import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { applyUpdatesWhen } from './pwa'

class Worker extends EventTarget {
  constructor(state) {
    super()
    this.state = state
  }

  async become(state) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
    await nextTick()
  }
}

describe('applyUpdatesWhen', () => {
  let serviceWorker, reload

  beforeEach(() => {
    serviceWorker = Object.assign(new EventTarget(), { controller: null, register: vi.fn().mockResolvedValue() })
    reload = vi.fn()
    vi.stubEnv('PROD', true)
    vi.stubGlobal('navigator', { serviceWorker })
    vi.stubGlobal('document', new EventTarget())
    vi.stubGlobal('location', { reload })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  /** A new version takes over the page, and is still activating. */
  const takeOver = async () => {
    const worker = new Worker('activating')
    serviceWorker.controller = worker
    serviceWorker.dispatchEvent(new Event('controllerchange'))
    await nextTick()
    return worker
  }

  it('reloads only when the new version is active', async () => {
    serviceWorker.controller = new Worker('activated')
    applyUpdatesWhen(ref(true))
    const second = await takeOver()
    expect(reload).not.toHaveBeenCalled()
    await second.become('activated')
    expect(reload).toHaveBeenCalledOnce()
  })

  it('does not reload if the page is no longer safe when the new version becomes active, but later', async () => {
    serviceWorker.controller = new Worker('activated')
    const isSafe = ref(true)
    applyUpdatesWhen(isSafe)
    const second = await takeOver()
    isSafe.value = false
    await second.become('activated')
    expect(reload).not.toHaveBeenCalled()
    isSafe.value = true
    await nextTick()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('waits for the last version when another one takes over in the meantime', async () => {
    const first = new Worker('activated')
    serviceWorker.controller = first
    const isSafe = ref(false)
    applyUpdatesWhen(isSafe)
    const second = await takeOver()
    await second.become('activated')
    const third = await takeOver()
    await second.become('redundant')
    isSafe.value = true
    await nextTick()
    expect(reload).not.toHaveBeenCalled()
    await third.become('activated')
    expect(reload).toHaveBeenCalledOnce()
  })

  it('goes on with the old version if the new one is discarded, and accepts the next one', async () => {
    serviceWorker.controller = new Worker('activated')
    applyUpdatesWhen(ref(true))
    const second = await takeOver()
    await second.become('redundant')
    expect(reload).not.toHaveBeenCalled()
    const third = await takeOver()
    await third.become('activated')
    expect(reload).toHaveBeenCalledOnce()
  })

  it('does not reload for the first version, only for the next one', async () => {
    applyUpdatesWhen(ref(true))
    const first = await takeOver()
    await first.become('activated')
    expect(reload).not.toHaveBeenCalled()
    const second = await takeOver()
    await first.become('redundant')
    await second.become('activated')
    expect(reload).toHaveBeenCalledOnce()
  })
})
