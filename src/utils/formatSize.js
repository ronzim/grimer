const UNITS = ['B', 'KB', 'MB', 'GB']

export function formatSize(bytes) {
  let unit = 0
  while (bytes >= 1000 && unit < UNITS.length - 1) {
    bytes /= 1000
    unit++
  }
  return `${unit < 2 ? Math.round(bytes) : bytes.toFixed(1)} ${UNITS[unit]}`
}
