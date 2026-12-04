import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// The golden-journey viewport renders the real 3D heart, not an emoji that claims a live mesh.
const meja = readFileSync(new URL('../../src/domains/medstudyhub/ui/GoldenJourneyWorkbench.tsx', import.meta.url), 'utf8')
assert.ok(!meja.includes('Mesh Active'), 'no claim of an active mesh without one')
assert.ok(!meja.includes('🫀'), 'no emoji stand-in for the heart')
assert.match(meja, /anatomyViewport \?\?/, 'the viewport is injected, with an honest fallback')

const halaman = readFileSync(new URL('../../src/pages/medstudy/MedStudyHubBase.tsx', import.meta.url), 'utf8')
assert.match(halaman, /anatomyViewport=\{<CardiacCycle3D/, 'the page injects the cardiac 3D model')

console.log('golden-journey-real-heart: real heart injected, emoji and fake mesh status gone; passed')
