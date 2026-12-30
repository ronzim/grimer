import { expect, it } from 'vitest'
import { formatSize } from './formatSize'

it.each([
  [0, '0 B'],
  [999, '999 B'],
  [12_345, '12 KB'],
  [3_450_000, '3.5 MB'],
  [1_234_000_000, '1.2 GB']
])('%i bytes → %s', (bytes, expected) => {
  expect(formatSize(bytes)).toBe(expected)
})
