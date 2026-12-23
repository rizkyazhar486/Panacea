import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const src = readFileSync(resolve(process.cwd(), 'src/pages/bodyhub/Longevity.tsx'), 'utf8')

// 1. Syncs recorded labs via canonical account-scoped ambilLab()
assert.match(src, /import \{ ambilLab \} from '\.\.\/\.\.\/lib\/lab'/)
assert.match(src, /const lab = ambilLab\(\)/)

// 2. Organ biological age fails closed when inputs are missing unless explicitly simulated
assert.match(src, /const \[useOrganExample, setUseOrganExample\] = useState\(false\)/)
assert.match(src, /if \(missingOrganInputs\.length > 0 && !useOrganExample\) return null/)
assert.match(src, /Organ-age profile withheld — missing recorded inputs/)
assert.match(src, /SIMULATED_EDUCATIONAL · clinically_reviewed=false/)

// 3. CGM variability fails closed when no readings entered unless explicitly simulated
assert.match(src, /const \[useCgmExample, setUseCgmExample\] = useState\(false\)/)
assert.match(src, /activeCgmSamples\.length > 0 \? analyzeContinuousGlucoseVariability\(activeCgmSamples\) : null/)
assert.match(src, /No CGM readings loaded yet/)
assert.match(src, /SIMULATED_EDUCATIONAL · Reference trace/)

// 4. Old silent fallback warning text removed
assert.doesNotMatch(src, /Illustration only: unentered organ fields fall back to reference defaults/)

console.log('longevity-precision-honesty: PASS')
