// The motion lab's skeleton, checked on the REAL rig file through the REAL loader.
// PR #3365 shipped with a lookup by file name ("THIGH.L"); GLTFLoader loads that joint as "THIGHL", so the panel
// said "missing the expected joints" for everyone while every test stayed green, because no test loaded the rig.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { RIG_BONE_ORDER, applyPose, boneDirection, buildRigState, rigNode } from '../../src/domains/personal-health/adapters/poseRigRetarget.ts'
import type { RigBoneId, RigPoseTarget } from '../../src/domains/personal-health/engine/poseVideoKinematics.ts'

;(globalThis as { self?: unknown }).self ??= globalThis
await MeshoptDecoder.ready
const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)
const bytes = readFileSync(new URL('../../public/bodyexposure/adult_male.rig_rom.glb', import.meta.url))
const load = async () => (await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '')).scene

const deg = (a: THREE.Vector3, b: THREE.Vector3) => (a.angleTo(b) * 180) / Math.PI
const unit = (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).normalize(); return { x: v.x, y: v.y, z: v.z } }
const PELVIS = { xLeft: { x: 1, y: 0, z: 0 }, yUp: { x: 0, y: 1, z: 0 }, zForward: { x: 0, y: 0, z: 1 } }

// Positive: every joint of the shipped rig is found, although the loader renamed it.
const root = await load()
assert.equal(root.getObjectByName('THIGH.L'), undefined, 'the loader keeps dots in names now; rigNode can be simplified')
assert.ok(rigNode(root, 'THIGH.L'), 'the left hip joint must be found by its file name')
const rig = buildRigState(root)
assert.ok(rig, 'the shipped rig must be drivable')
assert.deepEqual([...rig.bones.keys()], [...RIG_BONE_ORDER], 'all ten limb segments are bound')

// Positive: a walking pose points every bone along its tracked segment.
const walk: Record<RigBoneId, { x: number; y: number; z: number }> = {
  'THIGH.L': unit(0.05, -1, 0.45), 'SHIN.L': unit(0, -1, 0.1), 'FOOT.L': unit(0.1, -0.2, 1),
  'THIGH.R': unit(-0.05, -1, -0.3), 'SHIN.R': unit(0, -1, -0.8), 'FOOT.R': unit(-0.1, -0.9, 0.5),
  'UPPER_ARM.L': unit(0.2, -1, -0.4), 'FOREARM.L': unit(0.1, -1, 0.1),
  'UPPER_ARM.R': unit(-0.2, -1, 0.4), 'FOREARM.R': unit(-0.1, -0.7, 0.8),
}
applyPose(rig, { truthClass: 'retargeted_est', pelvis: PELVIS, bones: walk })
for (const id of RIG_BONE_ORDER) {
  const d = boneDirection(rig, id)!
  assert.ok(deg(d, new THREE.Vector3(walk[id].x, walk[id].y, walk[id].z)) < 0.01, `${id} must follow the video segment`)
}

// Positive: scrubbing back to a moment gives the same pose; nothing carries over from the poses in between.
const pose = () => [rig.pelvis, ...[...rig.bones.values()].map((b) => b.node)].map((o) => o.quaternion.toArray())
const first = pose()
applyPose(rig, { truthClass: 'retargeted_est', pelvis: { xLeft: unit(1, 0, 0.3), yUp: { x: 0, y: 1, z: 0 }, zForward: unit(-0.3, 0, 1) }, bones: { 'THIGH.L': walk['THIGH.R'], 'SHIN.R': walk['SHIN.L'] } })
assert.notDeepEqual(pose(), first, 'another moment moves the skeleton')
applyPose(rig, { truthClass: 'retargeted_est', pelvis: PELVIS, bones: walk })
assert.deepEqual(pose(), first, 'the same moment gives the same pose')

// Boundary: a segment the model did not see stays at rest relative to its parent, and no target returns to rest.
const partial: RigPoseTarget = { truthClass: 'retargeted_est', pelvis: null, bones: { 'THIGH.L': walk['THIGH.L'] } }
applyPose(rig, partial)
assert.ok(rig.bones.get('SHIN.L')!.node.quaternion.equals(rig.bones.get('SHIN.L')!.restLocal), 'an unseen shank is not guessed')
applyPose(rig, null)
for (const [id, b] of rig.bones) assert.ok(b.node.quaternion.equals(b.restLocal), `${id} returns to rest without a pose`)

// Negative: the same rig without one joint is refused as a whole, not half driven.
const broken = await load()
rigNode(broken, 'TOE.R')!.removeFromParent()
assert.equal(buildRigState(broken), null, 'a rig without a joint must be refused')

console.log(`motion lab rig: ${rig.bones.size}/10 segments bound on the shipped rig, each follows its tracked direction; a rig with a missing joint is refused`)
