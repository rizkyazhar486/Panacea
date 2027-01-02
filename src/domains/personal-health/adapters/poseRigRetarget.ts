// Pose track -> articulated skeleton rig. Three.js scene-graph maths only (no React, no renderer), so the real
// rig file can be loaded and checked in an offline test.
import * as THREE from 'three'
import type { RigBoneId, RigPoseTarget } from '../engine/poseVideoKinematics.ts'

/** Bone -> the node that sits at its distal joint; the rest-pose bone axis is the direction to it. */
const DISTAL: Readonly<Record<RigBoneId, string>> = {
  'THIGH.L': 'SHIN.L', 'SHIN.L': 'FOOT.L', 'FOOT.L': 'TOE.L',
  'THIGH.R': 'SHIN.R', 'SHIN.R': 'FOOT.R', 'FOOT.R': 'TOE.R',
  'UPPER_ARM.L': 'FOREARM.L', 'FOREARM.L': 'HAND.L',
  'UPPER_ARM.R': 'FOREARM.R', 'FOREARM.R': 'HAND.R',
}
/** Parent-first so each bone is solved after the bone it hangs from. */
export const RIG_BONE_ORDER: readonly RigBoneId[] = ['THIGH.L', 'SHIN.L', 'FOOT.L', 'THIGH.R', 'SHIN.R', 'FOOT.R', 'UPPER_ARM.L', 'FOREARM.L', 'UPPER_ARM.R', 'FOREARM.R']

export interface RigState {
  readonly pelvis: THREE.Object3D
  readonly pelvisRestLocal: THREE.Quaternion
  /** Inverse of the rest subject frame (x left, y up, z forward) in world space. */
  readonly restFrameInv: THREE.Quaternion
  readonly bones: Map<RigBoneId, { node: THREE.Object3D; restLocal: THREE.Quaternion; axisLocal: THREE.Vector3 }>
}

/**
 * Find a joint by its name in the rig file. GLTFLoader strips the characters "[ ] . : /" from node names, so
 * "THIGH.L" is loaded as "THIGHL": looking up only the file name finds nothing.
 */
export function rigNode(root: THREE.Object3D, fileName: string): THREE.Object3D | null {
  return root.getObjectByName(fileName) ?? root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(fileName)) ?? null
}

function basisQuat(x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3): THREE.Quaternion {
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
}

function frameFromPoints(lHip: THREE.Vector3, rHip: THREE.Vector3, lSh: THREE.Vector3, rSh: THREE.Vector3): THREE.Quaternion | null {
  const x = lHip.clone().sub(rHip).normalize()
  const up = lSh.clone().add(rSh).multiplyScalar(0.5).sub(lHip.clone().add(rHip).multiplyScalar(0.5)).normalize()
  const y = up.sub(x.clone().multiplyScalar(up.dot(x))).normalize()
  const z = new THREE.Vector3().crossVectors(x, y).normalize()
  if (![x, y, z].every((v) => Number.isFinite(v.x) && v.lengthSq() > 0.5)) return null
  return basisQuat(x, y, z)
}

/** Null when any of the ten limb joints or the pelvis is missing: a partly driven skeleton is never shown. */
export function buildRigState(root: THREE.Object3D): RigState | null {
  root.updateMatrixWorld(true)
  const pelvis = rigNode(root, 'PELVIS')
  const lHip = rigNode(root, 'THIGH.L'), rHip = rigNode(root, 'THIGH.R')
  const lSh = rigNode(root, 'UPPER_ARM.L'), rSh = rigNode(root, 'UPPER_ARM.R')
  if (!pelvis || !lHip || !rHip || !lSh || !rSh) return null
  const w = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
  const rest = frameFromPoints(w(lHip), w(rHip), w(lSh), w(rSh))
  if (!rest) return null
  const bones: RigState['bones'] = new Map()
  for (const id of RIG_BONE_ORDER) {
    const node = rigNode(root, id)
    const distal = rigNode(root, DISTAL[id])
    if (!node || !distal) return null
    const axisLocal = node.worldToLocal(w(distal)).normalize()
    if (!Number.isFinite(axisLocal.x) || axisLocal.lengthSq() < 0.5) return null
    bones.set(id, { node, restLocal: node.quaternion.clone(), axisLocal })
  }
  return { pelvis, pelvisRestLocal: pelvis.quaternion.clone(), restFrameInv: rest.invert(), bones }
}

const _q = new THREE.Quaternion()
const _pq = new THREE.Quaternion()
const _v = new THREE.Vector3()
const _t = new THREE.Vector3()

/** Swing-only retarget: rotate each bone so its rest axis points along the tracked segment. Twist stays at rest. */
export function applyPose(rig: RigState, target: RigPoseTarget | null): void {
  rig.pelvis.quaternion.copy(rig.pelvisRestLocal)
  for (const b of rig.bones.values()) b.node.quaternion.copy(b.restLocal)
  if (target?.pelvis) {
    const { xLeft, yUp, zForward } = target.pelvis
    const tq = basisQuat(new THREE.Vector3(xLeft.x, xLeft.y, xLeft.z), new THREE.Vector3(yUp.x, yUp.y, yUp.z), new THREE.Vector3(zForward.x, zForward.y, zForward.z))
    const delta = tq.multiply(rig.restFrameInv)
    rig.pelvis.updateWorldMatrix(true, false)
    const restWorld = rig.pelvis.getWorldQuaternion(new THREE.Quaternion())
    const newWorld = delta.multiply(restWorld)
    const parentWorld = rig.pelvis.parent ? rig.pelvis.parent.getWorldQuaternion(_pq) : _pq.identity()
    rig.pelvis.quaternion.copy(parentWorld.invert().multiply(newWorld))
  }
  rig.pelvis.updateWorldMatrix(true, true)
  if (!target) return
  for (const id of RIG_BONE_ORDER) {
    const b = rig.bones.get(id)
    const d = target.bones[id]
    if (!b || !d) continue
    b.node.updateWorldMatrix(true, false)
    const world = b.node.getWorldQuaternion(new THREE.Quaternion())
    _v.copy(b.axisLocal).applyQuaternion(world).normalize()
    _t.set(d.x, d.y, d.z)
    _q.setFromUnitVectors(_v, _t)
    const newWorld = _q.clone().multiply(world)
    const parentWorld = b.node.parent ? b.node.parent.getWorldQuaternion(_pq) : _pq.identity()
    b.node.quaternion.copy(parentWorld.invert().multiply(newWorld))
    b.node.updateWorldMatrix(false, true)
  }
}

/** World direction a bone points in now, from its joint to its distal joint. */
export function boneDirection(rig: RigState, id: RigBoneId): THREE.Vector3 | null {
  const b = rig.bones.get(id)
  if (!b) return null
  b.node.updateWorldMatrix(true, false)
  return b.axisLocal.clone().applyQuaternion(b.node.getWorldQuaternion(new THREE.Quaternion())).normalize()
}
