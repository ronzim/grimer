import { describe, expect, it, vi } from 'vitest'
import { createTurns } from './thumbnails'

/** A task that ends when told, and the list of those that have started. */
function createTasks() {
  const started = []
  const task = (name) => {
    const { promise, resolve, reject } = Promise.withResolvers()
    const run = () => {
      started.push(name)
      return promise
    }
    return { run, end: () => resolve(name), fail: () => reject(new Error(name)) }
  }
  return { started, task }
}

const near = (distance) => ({ signal: new AbortController().signal, getDistance: () => distance })

const settle = () => new Promise((resolve) => setTimeout(resolve))

describe('createTurns', () => {
  it('runs at most `limit` tasks together and returns their results', async () => {
    const inTurn = createTurns(2)
    const { started, task } = createTasks()
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(task)
    const results = [a, b, c, d].map(({ run }) => inTurn(run, near(0)))
    await settle()
    expect(started).toEqual(['a', 'b'])

    b.end()
    expect(await results[1]).toBe('b')
    await settle()
    expect(started).toEqual(['a', 'b', 'c'])

    for (const { end } of [a, c, d]) end()
    expect(await Promise.all(results)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('chooses the nearest when a place is free, and the first asked at the same distance', async () => {
    const inTurn = createTurns(1)
    const { started, task } = createTasks()
    const distances = { first: 0, far: 50, near: 10, alsoNear: 10, moving: 90 }
    const tasks = Object.keys(distances).map(task)
    const names = Object.keys(distances)
    names.forEach((name, i) => inTurn(tasks[i].run, { ...near(), getDistance: () => distances[name] }))
    await settle()
    distances.moving = 0 // the user scrolls while they wait
    for (const name of ['first', 'moving', 'near', 'alsoNear', 'far']) {
      tasks[names.indexOf(name)].end()
      await settle()
    }
    expect(started).toEqual(['first', 'moving', 'near', 'alsoNear', 'far'])
  })

  it('goes on after a task that fails', async () => {
    const inTurn = createTurns(1)
    const { started, task } = createTasks()
    const [bad, good] = ['bad', 'good'].map(task)
    const results = [inTurn(bad.run, near(0)), inTurn(good.run, near(0))]
    bad.fail()
    await expect(results[0]).rejects.toThrow('bad')
    good.end()
    expect(await results[1]).toBe('good')
    expect(started).toEqual(['bad', 'good'])
  })

  it('never runs a task aborted while it waits, and does not wait for it', async () => {
    const inTurn = createTurns(1)
    const { started, task } = createTasks()
    const [first, dropped, last] = ['first', 'dropped', 'last'].map(task)
    const controller = new AbortController()
    const getDistance = vi.fn(() => 0)
    const firstResult = inTurn(first.run, near(0))
    const droppedResult = inTurn(dropped.run, { signal: controller.signal, getDistance })
    const lastResult = inTurn(last.run, near(5))
    controller.abort()
    await expect(droppedResult).rejects.toThrow('aborted')

    getDistance.mockClear()
    first.end()
    last.end()
    expect(await Promise.all([firstResult, lastResult])).toEqual(['first', 'last'])
    expect(started).toEqual(['first', 'last'])
    expect(getDistance).not.toHaveBeenCalled() // its card may be gone
  })

  it('keeps the place of a task aborted while it runs until the task ends', async () => {
    const inTurn = createTurns(1)
    const { started, task } = createTasks()
    const [running, next] = ['running', 'next'].map(task)
    const controller = new AbortController()
    const result = inTurn(running.run, { signal: controller.signal, getDistance: () => 0 })
    inTurn(next.run, near(0))
    await settle()
    controller.abort() // the browser cannot stop a decoding: the memory is still in use
    await settle()
    expect(started).toEqual(['running'])

    running.end()
    expect(await result).toBe('running')
    await settle()
    expect(started).toEqual(['running', 'next'])
  })
})
