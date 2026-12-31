/** A choice remembered from the last time, as a text. null if there is none, or if the browser denies the storage. */
export function loadPreference(name) {
  try {
    return localStorage.getItem(`grimer-${name}`)
  } catch {
    return null
  }
}

export function savePreference(name, value) {
  try {
    localStorage.setItem(`grimer-${name}`, value)
  } catch (err) {
    console.warn('This choice is not remembered:', name, err)
  }
}
