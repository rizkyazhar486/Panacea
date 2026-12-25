import assert from 'node:assert/strict'
import { patientAvatarPalette } from '../../src/components/layout/patientAvatarPalette.ts'

const luminance = (hex: string) => {
  const channels = [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
  const linear = channels.map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}
const colors = ['#94a3b8', '#00BF63', '#0B7A4B', '#3b82f6', '#8b5cf6', '#FF3131', '#f59e0b', '#0f766e', '#64748b', '#000000', '#ffffff', '#767676']
for (const hex of colors) {
  const { backgroundColor, color } = patientAvatarPalette(hex)
  assert.equal(backgroundColor, hex, 'opaque avatar hue preserved')
  assert.ok(['#000000', '#ffffff'].includes(color))
  const a = luminance(backgroundColor)
  const b = luminance(color)
  assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5, hex)
}
for (const invalid of ['transparent', '', '#abc', 'rgb(0, 0, 0)']) {
  const fallback = patientAvatarPalette(invalid)
  assert.equal(fallback.backgroundColor, '#64748b')
  const a = luminance(fallback.backgroundColor)
  const b = luminance(fallback.color)
  assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5)
}
console.log('patient avatar contrast: 16/16 opaque palette cases, AA ≥4.5')
