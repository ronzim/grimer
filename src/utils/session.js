import { ref } from 'vue'

/*
 * One saved session, to start again from where the user was when the app is closed:
 * { folder, sortOrder, judged: [{ name, size, lastModified, isMarked }] }, with the photos in the order they were judged.
 * It is always written whole, so what is on the disk is something that was on the screen, never a mix.
 */

const DB_NAME = 'grimer'
const STORE = 'session'
const KEY = 'last'
const VERSION = 1 // of the format: a session saved with another one is ignored
const OPEN_TIMEOUT = 2000 // ms: the first screen waits for the saved session, but not forever

/** How many saves are not on the disk yet. */
export const pendingSaves = ref(0)
let lastSave = 0

const resultOf = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

let connection = null // a promise, kept until the browser closes it

const connect = () => connection ??= openDatabase().catch((err) => {
  connection = null // the next time it tries again
  throw err
})

async function openDatabase() {
  const request = indexedDB.open(DB_NAME)
  request.onupgradeneeded = () => request.result.createObjectStore(STORE)
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('The browser does not answer')), OPEN_TIMEOUT))
  const db = await Promise.race([resultOf(request), timeout])
  db.onclose = () => { connection = null }
  return db
}

/** The browser runs the writes in the order they are asked for, so an old one never covers a new one. */
async function write(operation) {
  const db = await connect()
  const transaction = db.transaction(STORE, 'readwrite', { durability: 'strict' }) // also if the phone turns off
  operation(transaction.objectStore(STORE))
  const written = new Promise((resolve, reject) => {
    transaction.oncomplete = resolve
    transaction.onabort = () => reject(transaction.error)
  })
  transaction.commit() // or it would wait for this page, which may be closing or have a dialog open
  await written
}

/** Takes the place of the saved session; with null there is none any more. It never fails: at worst nothing is saved. */
export async function saveSession(session) {
  const thisSave = ++lastSave
  pendingSaves.value++
  try {
    await write((store) => session ? store.put({ version: VERSION, ...session }, KEY) : store.delete(KEY))
  } catch (err) {
    console.warn('The choices are not saved:', err)
    // No session is better than an old one, where a photo that is no longer marked still is. It works on a full disk too
    if (thisSave === lastSave) await write((store) => store.delete(KEY)).catch(() => {})
  } finally {
    pendingSaves.value--
  }
}

const isValid = (session) => session?.version === VERSION && session.folder?.kind === 'directory' &&
  Array.isArray(session.judged) && session.judged.every((photo) => typeof photo?.isMarked === 'boolean')

/** The saved session, or null if there is none or it cannot be read. It never fails. */
export async function loadSession() {
  try {
    const db = await connect()
    const session = await resultOf(db.transaction(STORE).objectStore(STORE).get(KEY))
    return isValid(session) ? session : null
  } catch (err) {
    console.warn('The saved session cannot be read:', err)
    return null
  }
}

/**
 * Finds the judged photos among the `files` that are in the folder now. A choice is still good only for the same file:
 * same name, size and date. All the others, new or changed, have to be judged, and come later in the order they have.
 */
export function applyChoices(judged, files, details) {
  const byName = new Map(files.map((file) => [file.name, file]))
  const found = new Set()
  const marked = []
  for (const { name, size, lastModified, isMarked } of judged) {
    const file = byName.get(name)
    const now = details.get(file)
    if (!now || now.size !== size || now.lastModified !== lastModified) continue
    found.add(file)
    if (isMarked) marked.push(file)
  }
  return { files: [...found, ...files.filter((file) => !found.has(file))], judgedCount: found.size, marked }
}
