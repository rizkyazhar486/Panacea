/**
 * Every distinct font size and weight costs layout time on first use. Daily used 16
 * combinations in its main content, which took mobile blocking time over the 200 ms F2 limit.
 * Weight 900 was also never downloaded (index.html requests Inter up to 800).
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const FILES = ['src/pages/bodyhub/Harian.tsx', 'src/components/ui/PanaceaOsFocusRail.tsx']
const ALLOWED_SIZES = new Set(['10px', '11px', '12px', '13px', '16px'])

function typeProblems(source: string): string[] {
  const sizes = [...source.matchAll(/\btext-\[([\d.]+px)\]/g)].map((match) => match[1]!)
  const weights = [...source.matchAll(/\bfont-(black|extrabold|semibold|medium)\b/g)].map((match) => match[0])
  return [...new Set([...sizes.filter((size) => !ALLOWED_SIZES.has(size)), ...weights])]
}

for (const file of FILES) {
  assert.deepEqual(typeProblems(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')), [], file)
}

// Negative control: the old styles must be reported.
assert.deepEqual(typeProblems('text-[9.5px] font-black text-[17px] font-semibold'), ['9.5px', '17px', 'font-black', 'font-semibold'])

console.log('daily-type-scale: PASS')
