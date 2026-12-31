import { reactive } from 'vue'
import { expect, it } from 'vitest'
import { placeFile } from './placedFile'

const handle = { name: 'a.jpg', getFile() { return `content of ${this.name}` } }
const parent = {}

it('has the path of the file, and its parts', () => {
  expect(placeFile(handle, parent, 'Trips/Rome')).toMatchObject({ path: 'Trips/Rome/a.jpg', folder: 'Trips/Rome', name: 'a.jpg' })
  expect(placeFile(handle, parent, '')).toMatchObject({ path: 'a.jpg', folder: '', name: 'a.jpg' })
})

it('is still the same file when move() changes the handle', () => {
  const moving = { ...handle }
  const file = placeFile(moving, parent, 'Trips')
  moving.name = 'a (1).jpg'
  expect(file.path).toBe('Trips/a.jpg')
  expect(file.getFile()).toBe('content of a (1).jpg')
})

it('is not wrapped by Vue: what comes out of a reactive list is the same object that went in', () => {
  const file = placeFile(handle, parent, '')
  expect(reactive([file])[0]).toBe(file)
  expect([...reactive(new Set([file]))][0]).toBe(file)
})
