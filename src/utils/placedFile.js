/**
 * A file with its place. A handle knows only the name, which two folders can share and move() changes: the place is
 * known only by who has listed, or opened, the folder. So this is what the app uses in place of the handles:
 * - path: "Trips/Rome/a.jpg", starting from the folder opened by the user or, for a file in the trash, from the trash.
 *   It tells a file from all the others: never compare the names
 * - folder and name: the two parts of the path; folder is "" when the file is not in a subfolder
 * - handle: to move the file; parent: the handle of its folder, to delete it
 * - getFile(): the same as in the handle
 * It never changes: a file that has been moved is another one. Being frozen, Vue does not wrap it either, so it can be
 * compared with === and used as a key.
 */
export const placeFile = (handle, parent, folder) => Object.freeze({
  path: joinPath(folder, handle.name),
  folder,
  name: handle.name,
  handle,
  parent,
  getFile: () => handle.getFile()
})

export const joinPath = (folder, name) => folder ? `${folder}/${name}` : name
