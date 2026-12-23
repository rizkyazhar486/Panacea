import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { compareContact } from './compare-blender-gait-contact.mjs'

const native = JSON.parse(fs.readFileSync('bodyexposure/qa_reports/gait_contact_blender_reproduction.json', 'utf8'))
const official = () => Object.fromEntries(native.assets.map(asset => [asset.source, {
  schema: 'panacea-foot-contact/v2', source_sha256: asset.source_sha256,
  clips: structuredClone(asset.clips),
}]))

test('matching source-bound measurements and small cross-library float differences pass', () => {
  const reference = official()
  const male = reference['public/bodyexposure/adult_male.rig_rom.glb']
  male.clips.WALK.floor_m += 0.00005
  male.clips.WALK.heelPlantar.slide_max_mm += 0.01
  male.clips.WALK.heelPlantar.common_forward_speed_m_s += 0.0001
  const result = compareContact(native, reference)
  assert.ok(result.metric_pairs > 0)
  assert.ok(result.slide_mm > 0)
})

test('changed source, absent stance, phase window, and excessive slip difference fail closed', () => {
  const source = 'public/bodyexposure/adult_male.rig_rom.glb'
  const cases = [
    [report => { report[source].source_sha256 = 'forged' }, /unmatched source-bound/],
    [report => { report[source].clips.WALK.heelPlantar.phases_by_side.L = [] }, /phase windows/],
    [report => { report[source].clips.WALK.heelPlantar.slide_max_mm += 0.021 }, /difference exceeds/],
    [report => { report[source].clips.WALK.heelPlantar.slide_max_mm = NaN }, /difference exceeds/],
    [report => { report[source].clips.RUN.heelPlantar.slide_rms_mm = 0 }, /invented no-stance metric/],
    [report => { delete report[source].clips.RUN }, /missing RUN report/],
  ]
  for (const [mutate, reason] of cases) {
    const reference = official()
    mutate(reference)
    assert.throws(() => compareContact(native, reference), reason)
  }
})

// Comparator-only synthetic fixture: historical v1 native mesh values plus
// the committed JavaScript landmark values. This is not native evidence.
// The actual schema2 native run is independently produced by Blender.
function namedFixture() {
  const v2 = structuredClone(native)
  v2.schema_version = 2
  for (const asset of v2.assets) {
    const name = asset.source.split('/').at(-1).replace('.rig_rom.glb', '')
    const js = JSON.parse(fs.readFileSync(`bodyexposure/qa_reports/gait_foot_contact_reproduction.${name}.json`, 'utf8'))
    assert.equal(js.source_sha256, asset.source_sha256)
    for (const clip of ['WALK', 'RUN']) {
      for (const kind of ['heelCalcaneus', 'ballMT1']) asset.clips[clip][kind] = structuredClone(js.clips[clip][kind])
    }
  }
  const reference = Object.fromEntries(v2.assets.map(asset => [asset.source, {
    schema: 'panacea-foot-contact/v2', source_sha256: asset.source_sha256,
    clips: structuredClone(asset.clips),
  }]))
  return { v2, reference }
}

test('historical v1 proves only mesh parity; schema2 proves separate named metric coverage', () => {
  const legacy = compareContact(native, official())
  assert.equal(legacy.metric_pairs, 9)
  assert.equal(Object.hasOwn(legacy, 'named_metric_pairs'), false)
  const { v2, reference } = namedFixture()
  const result = compareContact(v2, reference)
  assert.equal(result.metric_pairs, 15)
  assert.equal(result.named_metric_pairs, 6)
})

test('schema2 rejects missing, substituted, unavailable, or inconsistent named evidence', () => {
  const source = 'public/bodyexposure/adult_male.rig_rom.glb'
  const cases = [
    [(n, r) => { delete n.assets[0].clips.WALK.ballMT1 }, /missing WALK ballMT1/],
    [(n, r) => { n.assets[0].clips.WALK.ballMT1.landmark.available_by_side.L = false }, /landmark identity/],
    [(n, r) => { n.assets[0].clips.WALK.ballMT1.phases_by_side.L = [] }, /phase windows/],
    [(n, r) => { n.assets[0].clips.WALK.ballMT1.slide_max_mm += 0.1 }, /difference exceeds/],
    [(n, r) => { n.assets[0].clips.RUN.heelCalcaneus.slide_rms_mm = 0 }, /invented no-stance metric/],
    [(n, r) => {
      for (const clip of [n.assets[0].clips.WALK, r[source].clips.WALK]) {
        clip.ballMT1.phases_by_side.L = []
      }
    }, /missing required bilateral stance evidence/],
    [(n, r) => {
      delete n.assets[0].clips.WALK.ballMT1.landmark
      delete r[source].clips.WALK.ballMT1.landmark
    }, /bilateral availability/],
  ]
  for (const [mutate, reason] of cases) {
    const { v2, reference } = namedFixture()
    mutate(v2, reference)
    assert.throws(() => compareContact(v2, reference), reason)
  }
})

test('actual native schema2 evidence reproduces every named pair on the pinned source reports', () => {
  const measuredNative = JSON.parse(fs.readFileSync('bodyexposure/qa_reports/gait_contact_blender_reproduction.v2.json', 'utf8'))
  assert.equal(measuredNative.schema_version, 2)
  const sourceReports = Object.fromEntries(measuredNative.assets.map(asset => {
    const name = asset.source.split('/').at(-1).replace('.rig_rom.glb', '')
    return [asset.source, JSON.parse(fs.readFileSync(`bodyexposure/qa_reports/gait_foot_contact_reproduction.${name}.json`, 'utf8'))]
  }))
  const result = compareContact(measuredNative, sourceReports)
  assert.equal(result.metric_pairs, 15)
  assert.equal(result.named_metric_pairs, 6)
})

test('actual zero-stance records reject all invented measures and contact samples on either side', () => {
  const cases = [
    ['stance_frames', 0],
    ['common_forward_speed_m_s', 42],
    ['slide_rms_mm', 0],
    ['slide_max_mm', 42],
    ['samples', [{ frame: 1 }]],
  ]
  for (const version of [1, 2]) {
    const n = JSON.parse(fs.readFileSync(
      version === 1
        ? 'bodyexposure/qa_reports/gait_contact_blender_reproduction.json'
        : 'bodyexposure/qa_reports/gait_contact_blender_reproduction.v2.json', 'utf8'))
    const r = Object.fromEntries(n.assets.map(asset => {
      const name = asset.source.split('/').at(-1).replace('.rig_rom.glb', '')
      return [asset.source, JSON.parse(fs.readFileSync(`bodyexposure/qa_reports/gait_foot_contact_reproduction.${name}.json`, 'utf8'))]
    }))
    const source = n.assets[0].source
    const kind = version === 1 ? 'heelPlantar' : 'heelCalcaneus'
    assert.equal(n.assets[0].clips.RUN[kind].stance_phases, 0)
    assert.equal(r[source].clips.RUN[kind].stance_phases, 0)
    for (const [field, value] of cases) {
      for (const side of ['native', 'official']) {
        const a = structuredClone(n), b = structuredClone(r)
        const entry = side === 'native' ? a.assets[0].clips.RUN[kind] : b[source].clips.RUN[kind]
        entry[field] = value
        assert.throws(() => compareContact(a, b), /invented no-stance metric|invalid no-stance evidence/,
          `v${version} ${side} ${field}`)
      }
    }
    for (const value of [null, -1, 0.5]) {
      const a = structuredClone(n), b = structuredClone(r)
      a.assets[0].clips.RUN[kind].stance_phases = value
      b[source].clips.RUN[kind].stance_phases = value
      assert.throws(() => compareContact(a, b), /invalid stance count/)
    }
    const a = structuredClone(n), b = structuredClone(r)
    a.assets[0].clips.RUN[kind].phases_by_side.L = [{ start: 1 }]
    b[source].clips.RUN[kind].phases_by_side.L = [{ start: 1 }]
    assert.throws(() => compareContact(a, b), /invalid no-stance evidence/)
  }
})
