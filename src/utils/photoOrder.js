export const SORT_ORDERS = { newest: 'Newest first', oldest: 'Oldest first' }

const STORAGE_KEY = 'grimer-sort-order'
const FILES_AT_ONCE = 50 // one at a time takes five times longer, and more than this is no faster

// Always the same language: the order must not change with the settings of the phone
const nameCollator = new Intl.Collator('en', { numeric: true })

/** Name, size and modification date of each file, as they are now. The files that cannot be read are missing. */
export async function readDetails(files) {
  const details = new Map()
  for (let start = 0; start < files.length; start += FILES_AT_ONCE) {
    await Promise.all(files.slice(start, start + FILES_AT_ONCE).map(async (file) => {
      try {
        const { name } = file // move() changes it
        const { size, lastModified } = await file.getFile()
        details.set(file, { name, size, lastModified })
      } catch (err) {
        console.warn('Cannot read the date:', file.name, err)
      }
    }))
  }
  return details
}

/**
 * Returns the files in the order they are shown, whatever order they come in: by date, then by name ("2" before "10").
 * The files without a date are at the end, never left out.
 */
export function sortByDate(files, details, sortOrder) {
  const direction = sortOrder === 'oldest' ? 1 : -1
  const position = (file) => details.has(file) ? details.get(file).lastModified * direction : Number.MAX_VALUE
  return [...files].sort((a, b) => position(a) - position(b) || compareNames(a.name, b.name))
}

// For the collator "1" and "01" are the same
const compareNames = (a, b) => nameCollator.compare(a, b) || (a < b ? -1 : 1)

/** The order chosen the last time, or the newest first. */
export function loadSortOrder() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'oldest' ? 'oldest' : 'newest'
  } catch { // the browser can deny the storage
    return 'newest'
  }
}

export function saveSortOrder(sortOrder) {
  try {
    localStorage.setItem(STORAGE_KEY, sortOrder)
  } catch (err) {
    console.warn('The photo order is not remembered:', err)
  }
}
