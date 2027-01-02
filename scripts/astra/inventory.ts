import { writeFileSync } from 'node:fs'

// Inclusive cluster endpoints from Section 3 of the owner execution matrix.
// This is a bootstrap inventory only. Never regenerate over implementation evidence.
const waves = [
  [10,20,30,40,50,60,70,80,90,100],
  [120,140,160,180,200,220],
  [240,260,280,300,320,340,360],
  [385,410,435,455,480,500],
  [518,544,562,586,610,630,650],
  [680,710,740,770,798,825],
  [855,885,915,945,972,1000],
]

export function pendingInventory() {
  const capabilities = []
  let next = 1
  for (const [w, ends] of waves.entries()) {
    for (const [c, end] of ends.entries()) {
      if (end < next) throw new Error('Overlapping cluster boundaries')
      const cluster = 'W' + (w + 1) + 'C' + String(c + 1).padStart(2, '0')
      for (; next <= end; next++) {
        capabilities.push({
          id: 'PM-' + String(next).padStart(4, '0'),
          wave: w + 1,
          cluster,
          sprint: w + 3,
          status: 'PENDING',
        })
      }
    }
  }
  if (next !== 1001) throw new Error('Incomplete matrix')
  return capabilities
}

if (import.meta.main) {
  const destination = new URL('../../registry/capabilities-1000.manifest.json', import.meta.url)
  writeFileSync(destination, JSON.stringify(pendingInventory(), null, 2) + '\n', { flag: 'wx' })
}
