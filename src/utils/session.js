import { ref } from 'vue'

/*
 * One saved session, to start again from where the user was when the app is closed. Two records:
 * - the session: { id, folderName, sortOrder, withSubfolders, judged: [{ path, size, lastModified, isMarked }] }, with the
 *   photos in the order they were judged. It is always written whole, so it is something that was on the screen, never a mix.
 * - the folder, whose key has the id of the session, so the choices made in a folder never end up in another one.
 *   Chromium takes a while to save a folder, and if the page is closed before the end everything written with it is lost:
 *   it is written when it is opened, not at every choice. And in a private window Chrome 153 crashes when it reads one
 *   back: only "Resume" does it.
 */

const DB_NAME = 'grimer'
const STORE = 'session'
const SESSION_KEY = 'last'
const folderKey = (id) => ['folder', id]
const VERSION = 2 // of the format: a session saved with another one is ignored, except the first
const TIMEOUT = 5000 // ms: later than this, the tap on "Resume" is too old to ask for the permission

/** How many saves are not on the disk yet. */
export const pendingSaves = ref(0)
let lastSave = 0

const resultOf = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

const inTime = (promise) => Promise.race([promise, new Promise((_, reject) => {
  setTimeout(() => reject(new Error('The browser does not answer')), TIMEOUT)
})])

let connection = null // a promise, kept until the browser closes it

const connect = () => connection ??= inTime(openDatabase()).catch((err) => {
  connection = null // the next time it tries again
  throw err
})

async function openDatabase() {
  const request = indexedDB.open(DB_NAME)
  request.onupgradeneeded = () => request.result.createObjectStore(STORE)
  const db = await resultOf(request)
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

let written = null // the folder on the disk with its id, as far as this page knows: { folder, id }

const put = ({ folder, ...session }) => {
  const isNew = written?.folder !== folder
  if (isNew) written = { folder, id: crypto.randomUUID() }
  const { id } = written
  return (store) => {
    if (isNew) {
      store.clear()
      store.put(folder, folderKey(id))
    }
    store.put({ version: VERSION, id, folderName: folder.name, ...session }, SESSION_KEY)
  }
}

const clear = () => {
  written = null // the next save has to write the folder again
  return (store) => store.clear()
}

/** Whether the folder is still there. When it cannot tell it says yes: the session has been saved all the same. */
async function isFolderSaved() {
  try {
    const store = (await connect()).transaction(STORE).objectStore(STORE)
    return !!written && await resultOf(store.getKey(folderKey(written.id))) !== undefined
  } catch {
    return true
  }
}

/** Takes the place of the saved session; with null there is none any more. It never fails: at worst nothing is saved. */
export async function saveSession(session) {
  const thisSave = ++lastSave
  const isLast = () => thisSave === lastSave
  pendingSaves.value++
  try {
    await write(session ? put(session) : clear())
    if (session && isLast() && !(await isFolderSaved()) && isLast()) { // another tab has opened a folder
      written = null
      await saveSession(session) // the last tab that saves wins
    }
  } catch (err) {
    console.warn('The choices are not saved:', err)
    // No session is better than an old one, where a photo that is no longer marked still is. It works on a full disk too
    if (isLast()) await write(clear()).catch(() => {})
  } finally {
    pendingSaves.value--
  }
}

const isValid = (session) => session?.version === VERSION && Array.isArray(session.judged) &&
  session.judged.every((photo) => typeof photo?.isMarked === 'boolean' && typeof photo.path === 'string')

/** Before the subfolders there were only names: all the photos were directly in the folder, where path and name are the same. */
const upgrade = (session) => session?.version === 1 && Array.isArray(session.judged)
  ? { ...session, version: VERSION, withSubfolders: false, judged: session.judged.map((photo) => ({ ...photo, path: photo?.name })) }
  : session

/** null if there is none, or it makes no sense. */
async function readSession(store) {
  const session = upgrade(await resultOf(store.get(SESSION_KEY)))
  return isValid(session) ? session : null
}

/** The saved session, without its folder. null if there is none or it cannot be read: it never fails. */
export async function loadSession() {
  try {
    const store = (await connect()).transaction(STORE).objectStore(STORE)
    const session = await readSession(store)
    const hasFolder = session && await resultOf(store.getKey(folderKey(session.id))) !== undefined
    return hasFolder ? session : null
  } catch (err) {
    console.warn('The saved session cannot be read:', err)
    return null
  }
}

/** The saved session with its folder, or null if there is none. It rejects when it cannot tell. */
export const loadSessionToResume = () => inTime((async () => {
  const store = (await connect()).transaction(STORE).objectStore(STORE)
  const session = await readSession(store)
  if (!session) return null
  const folder = await resultOf(store.get(folderKey(session.id)))
  if (folder?.kind !== 'directory') return null
  written = { folder, id: session.id }
  return { ...session, folder }
})())

/**
 * Finds the judged photos among the `files` that are in the folder now. A choice is still good only for the same file:
 * same path, size and date. All the others, new or changed, have to be judged, and come later in the order they have.
 */
export function applyChoices(judged, files, details) {
  const byPath = new Map(files.map((file) => [file.path, file]))
  const found = new Set()
  const marked = []
  for (const { path, size, lastModified, isMarked } of judged) {
    const file = byPath.get(path)
    const now = details.get(file)
    if (!now || now.size !== size || now.lastModified !== lastModified) continue
    found.add(file)
    if (isMarked) marked.push(file)
  }
  return { files: [...found, ...files.filter((file) => !found.has(file))], judgedCount: found.size, marked }
}
