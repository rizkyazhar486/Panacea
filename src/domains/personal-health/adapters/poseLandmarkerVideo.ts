// Browser boundary: runs MediaPipe Pose Landmarker (BlazePose GHUM 3D, 33 landmarks) over a local video
// file, frame by frame, on this device. The video never leaves the browser; only the model file is
// downloaded (once, then cached by the browser like any static asset).
//
// Frames are sampled by seeking a dedicated hidden <video> to fixed timestamps, so the extracted track is
// reproducible for the same file and sample rate, and the user's player is not disturbed.
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import { MAX_ANALYSIS_SECONDS, type PoseFrame, type PoseLandmarkPoint, type PoseTrack, type PoseTrackSource } from '../engine/poseVideoKinematics.ts'

export const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task'

export const POSE_TRACK_SOURCE: PoseTrackSource = {
  model: 'MediaPipe Pose Landmarker (BlazePose GHUM 3D, full, float16 v1)',
  modelUrl: POSE_MODEL_URL,
  license: 'Apache-2.0 (Google model card "BlazePose GHUM 3D")',
  runtime: '@mediapipe/tasks-vision WASM, CPU delegate, in this browser',
}


export interface ExtractOptions {
  readonly sampleFps: number
  readonly signal?: AbortSignal
  readonly onProgress?: (done: number, total: number) => void
}

interface DetectorLike {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): {
    landmarks: { x: number; y: number; z: number; visibility?: number }[][]
    worldLandmarks: { x: number; y: number; z: number; visibility?: number }[][]
  }
  close(): void
}

// A fresh detector per clip: VIDEO mode carries tracking state and needs increasing timestamps,
// so reusing one across clips would leak the previous clip's pose into the first frames.
async function createDetector(modelAssetPath = POSE_MODEL_URL): Promise<DetectorLike> {
  // Even with the CPU delegate, MediaPipe reads video frames through WebGL2. Without it every frame fails with a
  // raw "activeTexture" TypeError, so say what is missing before downloading the model.
  if (!document.createElement('canvas').getContext('webgl2')) {
    throw new Error('Pose tracking needs WebGL2, which is not available in this browser. Turn on hardware acceleration or try another browser or device.')
  }
  const { PoseLandmarker } = await import('@mediapipe/tasks-vision')
  return PoseLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
        baseOptions: { modelAssetPath, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
        outputSegmentationMasks: false,
      }) as unknown as Promise<DetectorLike>
}

function seekTo(video: HTMLVideoElement, t: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException('Aborted', 'AbortError')); return }
    const done = () => { cleanup(); resolve() }
    const fail = () => { cleanup(); reject(new Error('The video could not be read at this time position.')) }
    const abort = () => { cleanup(); reject(new DOMException('Aborted', 'AbortError')) }
    const timer = setTimeout(fail, 8000)
    const cleanup = () => {
      clearTimeout(timer)
      video.removeEventListener('seeked', done)
      video.removeEventListener('error', fail)
      signal?.removeEventListener('abort', abort)
    }
    video.addEventListener('seeked', done, { once: true })
    video.addEventListener('error', fail, { once: true })
    signal?.addEventListener('abort', abort, { once: true })
    video.currentTime = t
  })
}

function loadMetadata(video: HTMLVideoElement): Promise<void> {
  if (video.readyState >= 1 && Number.isFinite(video.duration)) return Promise.resolve()
  return new Promise((resolve, reject) => {
    video.addEventListener('loadedmetadata', () => resolve(), { once: true })
    video.addEventListener('error', () => reject(new Error('The video could not be decoded in this browser.')), { once: true })
  })
}

function copyPoints(points: { x: number; y: number; z: number; visibility?: number }[] | undefined): PoseLandmarkPoint[] | null {
  if (!points || points.length !== 33) return null
  return points.map((p) => (typeof p.visibility === 'number' ? { x: p.x, y: p.y, z: p.z, visibility: p.visibility } : { x: p.x, y: p.y, z: p.z }))
}

/** Extract a pose track from a local video URL (object URL of the user's file). */
export async function extractPoseTrack(videoUrl: string, options: ExtractOptions): Promise<PoseTrack> {
  const sampleFps = Math.max(1, Math.min(30, options.sampleFps))
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = videoUrl
  let detector: DetectorLike | null = null
  try {
    await loadMetadata(video)
    const duration = video.duration
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('The video has no readable duration.')
    if (video.videoWidth <= 0 || video.videoHeight <= 0) throw new Error('The video has no readable picture size.')
    const det = await createDetector()
    detector = det
    const end = Math.min(duration, MAX_ANALYSIS_SECONDS)
    const step = 1 / sampleFps
    const total = Math.floor(end / step) + 1
    const frames: PoseFrame[] = []
    let lastMs = -1
    for (let i = 0; i < total; i++) {
      if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      const t = Math.min(end, i * step)
      await seekTo(video, t, options.signal)
      // The task API requires strictly increasing timestamps.
      const ms = Math.max(lastMs + 1, Math.round(video.currentTime * 1000))
      lastMs = ms
      const result = det.detectForVideo(video, ms)
      frames.push({
        timestampSec: Number(video.currentTime.toFixed(4)),
        image: copyPoints(result.landmarks[0]),
        world: copyPoints(result.worldLandmarks[0]),
      })
      options.onProgress?.(i + 1, total)
      // Yield so the page stays responsive between inferences.
      await new Promise((r) => setTimeout(r, 0))
    }
    return {
      frames,
      sampleFps,
      videoWidthPx: video.videoWidth,
      videoHeightPx: video.videoHeight,
      durationSec: Number(end.toFixed(3)),
      source: POSE_TRACK_SOURCE,
    }
  } finally {
    detector?.close()
    video.removeAttribute('src')
    video.load()
  }
}

/** The smaller model of the same family (5.8 MB instead of 9.4 MB), for reading a live camera on a phone. */
const LIVE_MODEL_URL = POSE_MODEL_URL.replaceAll('pose_landmarker_full', 'pose_landmarker_lite')
const LIVE_PAUSE_MS = 40

/** Reads the pose from a playing camera until the signal stops it. Frames are read in memory and never kept. */
export async function watchPose(video: HTMLVideoElement, signal: AbortSignal, onFrame: (frame: PoseFrame) => void): Promise<void> {
  const detector = await createDetector(LIVE_MODEL_URL)
  try {
    let last = -1
    while (!signal.aborted) {
      const now = Math.max(last + 1, Math.round(performance.now()))
      if (video.readyState >= 2 && video.videoWidth > 0) {
        last = now
        const result = detector.detectForVideo(video, now)
        onFrame({ timestampSec: now / 1000, image: copyPoints(result.landmarks[0]), world: copyPoints(result.worldLandmarks[0]) })
      }
      await new Promise((done) => setTimeout(done, LIVE_PAUSE_MS))
    }
  } finally { detector.close() }
}
