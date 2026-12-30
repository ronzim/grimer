// Distance from what is visible, in screens. They differ, or a small scroll back and forth would load the same cards again
const NEAR_WITHIN = '100%'
const FAR_BEYOND = '200%'

const groups = new WeakMap() // by scroller: its cards share the observers, so they are told in the order of the page

function createGroup(scroller) {
  const listeners = new Map() // by card
  const createObserver = (margin, onEntry) => new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) onEntry(isIntersecting, listeners.get(target))
  }, { root: scroller, rootMargin: `${margin} 0px` })
  const observers = [
    createObserver(NEAR_WITHIN, (isInside, listener) => { if (isInside) listener?.(true) }),
    createObserver(FAR_BEYOND, (isInside, listener) => { if (!isInside) listener?.(false) })
  ]
  return { listeners, observers }
}

/**
 * Calls `onChange` with true when a card gets near to what is visible in the element that scrolls it, and with false
 * when it is far. Returns the function that stops it.
 */
export function watchProximity(card, scroller, onChange) {
  if (!groups.has(scroller)) groups.set(scroller, createGroup(scroller))
  const { listeners, observers } = groups.get(scroller)
  listeners.set(card, onChange)
  for (const observer of observers) observer.observe(card)
  return () => {
    for (const observer of observers) observer.unobserve(card)
    listeners.delete(card)
  }
}

/** Pixels to scroll before the card is visible, 0 if it already is. */
export function distanceToVisible(card, scroller) {
  const { top, bottom } = card.getBoundingClientRect()
  const visible = scroller.getBoundingClientRect()
  return Math.max(0, visible.top - bottom, top - visible.bottom)
}
