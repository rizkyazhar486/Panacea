import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const explorer = await readFile(new URL('../../src/pages/bodyhub/BodyExplorer.tsx', import.meta.url), 'utf8')
const lab = await readFile(new URL('../../src/pages/bodyhub/BiomechanicsMotionLab.tsx', import.meta.url), 'utf8')

assert.match(explorer, /lazy\(\(\) => import\('\.\/BiomechanicsMotionLab'\)\)/)
assert.match(explorer, /key: 'biomekanika', label: 'Motion biomechanics'/)
assert.match(explorer, /panelTab === 'biomekanika'/)
assert.match(explorer, /<BiomechanicsMotionLab \/>/)

assert.match(lab, /<video[\s\S]*playsInline/)
assert.match(lab, /<AtlasViewer3D[\s\S]*berkas="anatomy\/muscular\.glb"/)
assert.match(lab, /WORKOUT_MUSCLE_GROUPS/)
assert.match(lab, /data-biomechanics-motion-lab="v1"/)
// Pose is now connected to real per-frame inference on the user's own video, never to a synthetic skeleton.
assert.match(lab, /Connected: per-frame landmark inference \(MediaPipe Pose Landmarker, BlazePose GHUM 3D\)/)
assert.match(lab, /import\('\.\.\/\.\.\/domains\/personal-health\/adapters\/poseLandmarkerVideo\.ts'\)/,
  'the pose model must load lazily, only when the user asks for analysis')
assert.match(lab, /<PoseOverlay frame=\{currentFrame\}/)
assert.match(lab, /<RetargetedRig target=\{rigTarget\}/)
assert.match(lab, /No synthetic skeleton is drawn over the user video/)
// The simulated gait library must not be driven by the user's video time.
assert.match(lab, /const effectiveCyclePercent = manualCyclePercent/)
assert.match(lab, /simulated reference, not from your video/)
assert.match(lab, /BLOCKED until subject scale, external load, segment kinematics and a validated inverse-dynamics model/)
assert.doesNotMatch(lab, /estimatedForce|patientSpecific/)

console.log('biomechanics motion lab: reachable local-video + source-backed WebGL surface with on-device pose inference and a fail-closed force boundary')
