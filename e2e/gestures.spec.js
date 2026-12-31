import { expect, test } from './support/grimer'

const PHOTOS = ['1.jpg', '2.jpg', '3.jpg']

/** Runs a gesture that must not choose: same photo or video, back in its place, nothing marked. */
async function expectNoChoice(grimer, gesture) {
  const content = await grimer.media.innerHTML()
  const place = await grimer.card.boundingBox()
  await gesture()
  await expect.poll(() => grimer.card.boundingBox()).toEqual(place)
  expect(await grimer.media.innerHTML()).toBe(content)
  await expect(grimer.reviewButton).toBeHidden()
}

async function dragMouse(page, from, to, options) {
  await page.mouse.move(...from)
  await page.mouse.down(options)
  await page.mouse.move(...to, { steps: 8 })
  await page.mouse.up(options)
}

/** Deletes the marked photos and checks that they are the `removed` ones, and that only those left the disk. */
async function expectOnlyDeleted(grimer, removed) {
  const all = await grimer.filesOnDisk()
  await grimer.reviewButton.tap()
  expect(await grimer.reviewNames()).toEqual(removed)
  await grimer.moveToTrashButton.tap()
  await expect(grimer.reviewTitle).toBeHidden()
  expect(await grimer.filesOnDisk()).toEqual(all.filter((name) => !removed.includes(name)))
}

test.describe('touch', () => {
  test('a swipe shorter than the threshold chooses nothing', async ({ grimer }) => {
    await grimer.open(PHOTOS)
    await expectNoChoice(grimer, () => grimer.swipe(80))
    await expectNoChoice(grimer, () => grimer.swipe(-80))
  })

  test('a swipe interrupted by the system chooses nothing, nor does the tap that follows', async ({ grimer }) => {
    await grimer.open(PHOTOS)
    await expectNoChoice(grimer, async () => {
      await grimer.touch('touchStart', [130, 400])
      await grimer.moveTouch([[130, 400]], [[280, 400]])
      await grimer.touch('touchCancel')
    })
    await expectNoChoice(grimer, () => grimer.photo.tap({ force: true }))
  })

  for (const [name, first, second] of [
    ['apart', [[220, 400], [370, 400]], [[180, 400, 1], [30, 400, 1]]],
    ['together', [[370, 400], [220, 400]], [[30, 400, 1], [180, 400, 1]]]
  ]) {
    test(`two fingers moving ${name} choose nothing`, async ({ grimer }) => {
      await grimer.open(PHOTOS)
      await expectNoChoice(grimer, async () => {
        await grimer.touch('touchStart', first[0])
        await grimer.touch('touchStart', first[0], second[0])
        await grimer.moveTouch([first[0], second[0]], [first[1], second[1]])
        await grimer.touch('touchEnd')
      })
    })
  }

  test('after a second finger, a new swipe needs all the fingers up', async ({ grimer }) => {
    await grimer.open(PHOTOS)
    await expectNoChoice(grimer, async () => {
      await grimer.touch('touchStart', [100, 400])
      await grimer.touch('touchStart', [100, 400], [100, 600, 1])
      await grimer.touch('touchEnd', [100, 600, 1])
      await grimer.moveTouch([[100, 400]], [[300, 400]]) // the first finger goes on alone

      await grimer.touch('touchStart', [300, 400], [100, 600, 1])
      await grimer.touch('touchEnd', [300, 400])
      await grimer.moveTouch([[100, 600, 1]], [[300, 600, 1]]) // alone, but it went down with another one
      await grimer.touch('touchEnd')
    })
    await expectOnlyDeleted(grimer, [await grimer.swipeRight()])
  })

  for (const [name, ...path] of [
    ['mostly vertical', [150, 180], [262, 660]],
    ['that starts vertical', [100, 250], [100, 290], [300, 290]],
    ['that ends vertical', [120, 250], [260, 250], [260, 600]]
  ]) {
    test(`a drag ${name} chooses nothing`, async ({ grimer }) => {
      await grimer.open(PHOTOS)
      await expectNoChoice(grimer, async () => {
        await grimer.touch('touchStart', path[0])
        for (let i = 1; i < path.length; i++) await grimer.moveTouch([path[i - 1]], [path[i]])
        await grimer.touch('touchEnd')
      })
    })
  }

  test('a swipe that starts outside the photo chooses nothing', async ({ grimer }) => {
    await grimer.open(PHOTOS)
    const { y } = await grimer.card.boundingBox()
    await expectNoChoice(grimer, () => grimer.drag([100, y - 20], [300, y - 20]))
  })

  for (const [name, from, to, choice] of [
    ['right', [50, 400], [330, 400], 'removed'],
    ['left', [362, 400], [82, 400], 'kept']
  ]) {
    test(`two quick swipes to the ${name} both count`, async ({ grimer }) => {
      await grimer.open(PHOTOS)
      const swiped = await grimer.filesOnDisk()
      await grimer.drag(from, to)
      await grimer.page.waitForTimeout(80) // the card is still moving back to its place
      await grimer.drag(from, to)
      const last = await grimer.photoName()
      swiped.splice(swiped.indexOf(last), 1)

      // One photo is left, and choosing it opens the review: the two swipes made one choice each
      await (choice === 'removed' ? grimer.tapKeep() : grimer.tapDelete())
      const [removed, kept] = choice === 'removed' ? [swiped, [last]] : [[last], swiped]
      expect((await grimer.reviewNames()).sort()).toEqual(removed)
      await grimer.moveToTrashButton.tap()
      await expect(grimer.openFolderButton).toBeVisible()
      expect(await grimer.filesOnDisk()).toEqual(kept)
    })
  }

  for (const [direction, swipe] of [['right', 'swipeRight'], ['left', 'swipeLeft']]) {
    test(`after a swipe to the ${direction}, the first click without a press marks the photo on screen`, async ({ grimer }) => {
      await grimer.open(PHOTOS)
      const swiped = await grimer[swipe]()
      await expect(grimer.deleteButton).toBeEnabled()
      const clicked = await grimer.photoName()
      await grimer.deleteButton.evaluate((button) => button.click()) // like a screen reader
      await expect(grimer.photo).not.toHaveAttribute('alt', clicked)
      await expectOnlyDeleted(grimer, direction === 'right' ? [swiped, clicked] : [clicked])
    })
  }

  test('a button works right after a fast swipe', async ({ grimer }) => {
    await grimer.open(PHOTOS)
    const flick = async () => {
      await expect(grimer.deleteButton).toBeEnabled()
      const name = await grimer.photoName()
      await grimer.drag([100, 400], [300, 400])
      await grimer.page.waitForTimeout(80)
      return name
    }
    const removed = [await flick()]
    const next = await grimer.photoName()
    await grimer.keepButton.tap()
    await expect(grimer.photo).not.toHaveAttribute('alt', next)

    removed.push(await flick()) // the last photo: the review opens by itself
    expect(await grimer.reviewNames()).toEqual(removed)
    await grimer.moveToTrashButton.tap()
    await expect(grimer.openFolderButton).toBeVisible()
    expect(await grimer.filesOnDisk()).toEqual([next])
  })
})

test.describe('mouse', () => {
  test('a drag swipes the photo, and only the ones swiped right leave the disk', async ({ grimer, page }) => {
    await grimer.open(PHOTOS)
    const removed = await grimer.photoName()
    await dragMouse(page, [100, 400], [300, 400])
    await expect(grimer.photo).not.toHaveAttribute('alt', removed)
    const kept = await grimer.photoName()
    await dragMouse(page, [300, 400], [100, 400])
    await expect(grimer.photo).not.toHaveAttribute('alt', kept)
    await expectOnlyDeleted(grimer, [removed])
  })

  test('a drag with the right button chooses nothing', async ({ grimer, page }) => {
    await grimer.open(PHOTOS)
    await expectNoChoice(grimer, () => dragMouse(page, [100, 400], [300, 400], { button: 'right' }))
  })

  test('a drag ends with the left button, even if another one is still down', async ({ grimer, page }) => {
    await grimer.open(PHOTOS)
    await expectNoChoice(grimer, async () => {
      await page.mouse.move(100, 400)
      await page.mouse.down()
      await page.mouse.move(300, 400, { steps: 8 })
      await page.mouse.down({ button: 'right' })
      await page.mouse.up()
      await page.mouse.up({ button: 'right' })
    })
  })

  test('a swipe can end outside the window', async ({ grimer, page }) => {
    await grimer.open(PHOTOS)
    const name = await grimer.photoName()
    await dragMouse(page, [200, 400], [-50, 400])
    await expect(grimer.photo).not.toHaveAttribute('alt', name)
    await expect(grimer.reviewButton).toBeHidden()
  })

  // Dragging right along a button of more than 100 px used to mark the photo, and then click too
  const dragAlong = async (grimer, button) => {
    const { x, y, width, height } = await button.boundingBox()
    expect(width).toBeGreaterThan(110)
    await dragMouse(grimer.page, [x + 3, y + height / 2], [x + width - 3, y + height / 2])
  }

  test('pressing "Delete" and dragging along it marks one photo', async ({ grimer }) => {
    await grimer.open(PHOTOS)
    const removed = await grimer.photoName()
    await dragAlong(grimer, grimer.deleteButton)
    await expect(grimer.photo).not.toHaveAttribute('alt', removed)
    await expectOnlyDeleted(grimer, [removed])
  })

  test('pressing "Keep" and dragging along it keeps one photo', async ({ grimer }) => {
    await grimer.open(PHOTOS)
    const kept = await grimer.photoName()
    await dragAlong(grimer, grimer.keepButton)
    await expect(grimer.photo).not.toHaveAttribute('alt', kept)
    await expect(grimer.reviewButton).toBeHidden()
    await expectOnlyDeleted(grimer, [await grimer.tapDelete()])
  })

  test('pressing "Review" and dragging along it only opens the review', async ({ grimer }) => {
    await grimer.open(PHOTOS)
    const removed = [await grimer.tapDelete()]
    const next = await grimer.photoName()
    await dragAlong(grimer, grimer.reviewButton)
    expect(await grimer.reviewNames()).toEqual(removed)
    await grimer.backButton.tap()
    await expect(grimer.photo).toHaveAttribute('alt', next)
    await expectOnlyDeleted(grimer, removed)
  })
})

test.describe('video', () => {
  /** Points of the browser's own controls, which are in a closed shadow root: the seek bar and the play button. */
  const controls = async (grimer) => {
    const { x, y, width, height } = await grimer.video.boundingBox()
    const seekBar = (part) => [x + width * part, y + height - 22]
    return { seekBar, playButton: [x + 24, y + height - 48] }
  }
  const time = (grimer) => grimer.video.evaluate((video) => video.currentTime)

  for (const [name, drag] of [
    ['a finger', (grimer, from, to) => grimer.drag(from, to)],
    ['the mouse', (grimer, from, to) => dragMouse(grimer.page, from, to)]
  ]) {
    test(`dragging the seek bar with ${name} moves the video and chooses nothing`, async ({ grimer }) => {
      await grimer.open(['clip.webm'])
      const { seekBar } = await controls(grimer)
      await expectNoChoice(grimer, () => drag(grimer, seekBar(0.15), seekBar(0.75)))
      await expect.poll(() => time(grimer)).toBeGreaterThan(0.4)
      const later = await time(grimer)
      await expectNoChoice(grimer, () => drag(grimer, seekBar(0.75), seekBar(0.15)))
      await expect.poll(() => time(grimer)).toBeLessThan(later)
    })
  }

  test('the play button works and the video can be swiped', async ({ grimer }) => {
    await grimer.open(['clip.webm'])
    const { playButton } = await controls(grimer)
    await expectNoChoice(grimer, () => grimer.page.touchscreen.tap(...playButton))
    await expect.poll(() => time(grimer)).toBeGreaterThan(0)

    await grimer.swipe(200)
    await expect(grimer.reviewItems).toHaveCount(1)
    await grimer.moveToTrashButton.tap()
    await expect(grimer.openFolderButton).toBeVisible()
    expect(await grimer.filesOnDisk()).toEqual([])
  })

  test('a click on the video plays it', async ({ grimer }) => {
    await grimer.open(['clip.webm'])
    await expectNoChoice(grimer, () => grimer.video.click())
    await expect.poll(() => time(grimer)).toBeGreaterThan(0)
  })

  test('two fingers choose nothing even if one is on the controls', async ({ grimer }) => {
    await grimer.open(['clip.webm'])
    const finger = [...(await controls(grimer)).seekBar(0.5), 1]
    await expectNoChoice(grimer, async () => {
      await grimer.touch('touchStart', [100, 400])
      await grimer.touch('touchStart', [100, 400], finger)
      await grimer.moveTouch([[100, 400], finger], [[300, 400], finger])
      await grimer.touch('touchEnd')
    })
    await expectNoChoice(grimer, async () => {
      await grimer.touch('touchStart', [100, 400])
      await grimer.moveTouch([[100, 400]], [[300, 400]])
      await grimer.touch('touchStart', [300, 400], finger) // nothing moves from here on
      await grimer.touch('touchEnd')
    })
  })

  test('a drag on a full screen video chooses nothing', async ({ grimer }) => {
    await grimer.open(['clip.webm'])
    await expectNoChoice(grimer, async () => {
      await grimer.video.evaluate((video) => video.requestFullscreen())
      await grimer.swipe(200)
      await grimer.page.evaluate(() => document.exitFullscreen())
    })
  })
})
