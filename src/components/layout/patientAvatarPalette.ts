// Preserve opaque patient avatar colors; choose the higher-contrast
// black/white foreground using WCAG relative luminance. Unknown colors
// use a legible neutral palette, never a transparent background.
export function patientAvatarPalette(value: string): { backgroundColor: string; color: string } {
  const backgroundColor = /^#[0-9a-f]{6}$/i.test(value) ? value : '#64748b'
  const channels = [1, 3, 5].map((offset) => parseInt(backgroundColor.slice(offset, offset + 2), 16) / 255)
  const [r, g, b] = channels.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return { backgroundColor, color: (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? '#000000' : '#ffffff' }
}
