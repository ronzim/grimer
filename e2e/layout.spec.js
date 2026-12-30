import { expect, test } from './support/grimer'

for (const inset of [0, 48]) {
  test(`bottom buttons stay above a ${inset}px system bar`, async ({ grimer }) => {
    await grimer.open(['1.jpg', '2.jpg'])
    await grimer.setBottomInset(inset)
    const spaceBelow = (button) => button.evaluate((el) => window.innerHeight - el.getBoundingClientRect().bottom)

    await expect.poll(() => spaceBelow(grimer.keepButton)).toBeGreaterThanOrEqual(inset + 10)
    await expect.poll(() => spaceBelow(grimer.deleteButton)).toBeGreaterThanOrEqual(inset + 10)

    await grimer.tapDelete()
    await grimer.reviewButton.tap()
    await expect.poll(() => spaceBelow(grimer.moveToTrashButton)).toBeGreaterThanOrEqual(inset + 10)

    await grimer.moveToTrashButton.tap()
    await grimer.trashButton.tap()
    await expect.poll(() => spaceBelow(grimer.emptyTrashButton)).toBeGreaterThanOrEqual(inset + 10)
  })
}

test('the page may use the whole screen: without this, phones do not tell how tall the system bar is', async ({ grimer, page }) => {
  await grimer.open(['1.jpg'])
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/)
})
