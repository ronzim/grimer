import { expect, test } from './support/grimer'

const names = (count) => Array.from({ length: count }, (_, i) => `${i + 1}.jpg`)

/** Opens a folder of `count` photos, marks them all and returns their names in the order of the review. */
async function reviewAll(grimer, count) {
  await grimer.open(names(count))
  for (let i = 0; i < count; i++) await grimer.tapDelete()
  return grimer.reviewNames()
}

for (const [screen, viewport] of [
  ['phone', { width: 390, height: 800 }],
  ['desktop', { width: 1280, height: 800 }]
]) {
  test.describe(screen, () => {
    test.use({ viewport })

    test('with 30 photos every "Restore" can be tapped, and the last one frees the last photo', async ({ grimer }) => {
      const shown = await reviewAll(grimer, 30)
      expect(shown).toHaveLength(30)

      const covered = []
      for (const name of shown) {
        const reachable = await grimer.restoreButton(name).evaluate((button) => {
          button.scrollIntoView({ block: 'nearest' })
          const { x, y, width, height } = button.getBoundingClientRect()
          return document.elementFromPoint(x + width / 2, y + height / 2) === button
        })
        if (!reachable) covered.push(name)
      }
      expect(covered).toEqual([])
      // Only the grid scrolls: header and footer are still on screen
      await expect(grimer.backButton).toBeInViewport({ ratio: 1 })
      await expect(grimer.deleteForeverButton).toBeInViewport({ ratio: 1 })

      const last = shown.at(-1)
      await grimer.restoreButton(last).tap()
      await expect(grimer.reviewItems).toHaveCount(29)
      expect(await grimer.reviewNames()).toEqual(shown.slice(0, -1))
      await grimer.deleteForeverButton.tap()
      await expect(grimer.openFolderButton).toBeVisible()
      expect(await grimer.filesOnDisk()).toEqual([last])
    })

    for (const count of [1, 3]) {
      test(`with ${count} photo(s) the tiles are square and start from the top`, async ({ grimer }) => {
        await reviewAll(grimer, count)
        const tiles = await grimer.reviewItems.evaluateAll((items) => {
          const top = items[0].parentElement.getBoundingClientRect().top
          return items.map((item) => {
            const box = item.getBoundingClientRect()
            return { left: box.left, top: box.top - top, width: box.width, height: box.height }
          })
        })
        const gap = 10
        const columns = tiles.filter((tile) => tile.top === tiles[0].top).length
        for (const [i, tile] of tiles.entries()) {
          expect(tile.height).toBeCloseTo(tile.width, 0)
          expect(tile.top).toBeCloseTo(gap + Math.floor(i / columns) * (tile.height + gap), 0)
        }
      })
    }
  })
}
