const VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'webm', 'mkv'])
const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', ...VIDEO_EXTENSIONS])

const extensionOf = (name) => name.toLowerCase().split('.').pop()

export const isVideo = (name) => VIDEO_EXTENSIONS.has(extensionOf(name))

export async function scanDirectory(dirHandle) {
  const files = []
  
  // Iterate through the directory
  for await (const entry of dirHandle.values()) {
    if (entry.kind === 'file') {
      if (ALLOWED_EXTENSIONS.has(extensionOf(entry.name))) {
        files.push(entry) // Keep the handle
      }
    }
    // Optional: Recursion could go here if requested
  }
  
  return files
}
