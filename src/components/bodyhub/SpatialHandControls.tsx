import { useEffect, useRef, useState } from 'react'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import { boundedOrbit, clamp, pinchActive, readHand, smoothPointer, spreadDistance, type HandSample } from './spatialGestureMath'

import type { AtlasRepresentation } from './atlasRepresentation'

// A single spatial viewer may request or hold the camera in this document.
let cameraOwner: symbol | null = null
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
export type SpatialCommand =
  | { kind: 'orbit'; x: number; y: number }
  | { kind: 'zoom'; factor: number }
  | { kind: 'pick'; x: number; y: number }
  | { kind: 'spread' | 'unfold'; amount: number }
type Mode = 'orbit' | 'select' | 'particles' | 'unfold'
type Props = { unfold: number; onUnfold: (amount: number) => void; representation: AtlasRepresentation; onRepresentation: (mode: AtlasRepresentation) => void; onCommand: (command: SpatialCommand) => void; particles: number | null; onParticles: (value: number | null) => void }

export default function SpatialHandControls({ onCommand, particles, onParticles, representation, onRepresentation, unfold, onUnfold }: Props) {
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<'off' | 'loading' | 'live' | 'error'>('off')
  const [message, setMessage] = useState('')
  const [mode, setMode] = useState<Mode>('orbit')
  // Where the tracked fingertip points on the stage, in the same 0–1 frame a pick uses, so a pinch is never blind.
  const [pointer, setPointer] = useState<{ x: number; y: number; pinched: boolean } | null>(null)
  const cameraActive = status === 'live' || status === 'loading'
  const videoRef = useRef<HTMLVideoElement>(null)
  const cancelRef = useRef<() => void>(() => undefined)
  const current = useRef({ onCommand, mode, particlesEnabled: particles !== null })
  current.current = { onCommand, mode, particlesEnabled: particles !== null }

  function stop() {
    cancelRef.current()
    cancelRef.current = () => undefined
    setStatus('off')
    setMessage('')
    setPointer(null)
  }
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) { cancelRef.current(); setStatus('off'); setMessage('Camera stopped when the tab was hidden.') }
    }
    const leave = () => { cancelRef.current(); setStatus('off'); setMessage('Camera stopped.') }
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', hidden)
    return () => { window.removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', hidden); cancelRef.current() }
  }, [])

  async function start() {
    cancelRef.current()
    const video = videoRef.current
    if (!video || !navigator.mediaDevices?.getUserMedia) { setStatus('error'); setMessage('Camera unavailable. Touch and mouse still work.'); return }
    if (document.hidden || cameraOwner !== null) {
      setStatus('error')
      setMessage('Open a visible atlas and stop its other spatial camera session before starting.')
      return
    }
    const owner = Symbol()
    cameraOwner = owner
    let permissionPending = true
    const releaseOwner = () => { if (cameraOwner === owner) cameraOwner = null }
    let cancelled = false
    let stream: MediaStream | null = null
    let model: { close(): void } | null = null
    let timer: ReturnType<typeof setTimeout> | null = null
    const interrupted = () => {
      if (cancelled) return
      cancel()
      setStatus('error')
      setMessage('Camera interrupted. Restart it or use the manual controls.')
    }
    const cancel = () => {
      if (cancelled) return
      cancelled = true
      if (!permissionPending) releaseOwner()
      for (const track of stream?.getVideoTracks() ?? []) {
        track.removeEventListener('ended', interrupted)
        track.removeEventListener('mute', interrupted)
      }
      if (timer !== null) clearTimeout(timer)
      stream?.getTracks().forEach(track => track.stop())
      if (video.srcObject === stream) video.srcObject = null
      model?.close()
      model = null
      setPointer(null)
    }
    cancelRef.current = cancel
    setStatus('loading')
    setMessage('Requesting camera and loading the local hand model…')
    try {
      const acquired = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } } })
      permissionPending = false
      if (cancelled) { acquired.getTracks().forEach(track => track.stop()); releaseOwner(); return }
      stream = acquired
      const tracks = stream.getVideoTracks()
      if (!tracks.length || tracks.some(track => track.readyState !== 'live' || track.muted)) {
        interrupted()
        return
      }
      for (const track of tracks) {
        track.addEventListener('ended', interrupted)
        track.addEventListener('mute', interrupted)
      }
      setMessage('Camera active · loading the on-device hand model…')
      video.srcObject = stream
      await video.play()
      if (cancelled) return
      const { HandLandmarker } = await import('@mediapipe/tasks-vision')
      if (cancelled) return
      const detector = await HandLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
        baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' }, runningMode: 'VIDEO', numHands: 2,
        minHandDetectionConfidence: 0.65, minHandPresenceConfidence: 0.65, minTrackingConfidence: 0.65,
      })
      if (cancelled) { detector.close(); return }
      model = detector
      setStatus('live')
      setMessage('Camera active · local processing · visual interaction only')
      let last: HandSample | null = null
      let pinched = false
      let armed = false
      let stable = 0
      let lastSpread: number | null = null
      let lastMode = current.current.mode
      let lastVideo = -1
      let lastFrameAt = performance.now()
      let lastHand = ''
      const reset = () => { last = null; pinched = false; armed = false; stable = 0; lastSpread = null; setPointer(null) }
      const loop = () => {
        if (cancelled) return
        try {
          if (!stream?.getVideoTracks().some(track => track.readyState === 'live')) throw Error('Camera stopped')
          const now = performance.now()
          if (now - lastFrameAt > 350) reset()
          if (now - lastFrameAt > 2500) throw Error('Camera frames stalled')
          if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 && video.currentTime !== lastVideo) {
            const elapsedMs = now - lastFrameAt
            lastFrameAt = now
            lastVideo = video.currentTime
            const { mode: action, onCommand: send } = current.current
            if (action !== lastMode) { reset(); lastMode = action }
            const result = detector.detectForVideo(video, now)
            const hands = result.landmarks.map(points => readHand(points, video.videoWidth / video.videoHeight))
            const identity = result.handedness[0]?.[0]?.categoryName ?? ''
            if (hands.length === 1 && identity !== lastHand) reset()
            lastHand = hands.length === 1 ? identity : ''
            // Missing geometry for either hand suppresses the whole pair.
            const first = hands[0]
            const second = hands[1]
            if (hands.length === 2 && first && second) {
              last = null; pinched = false; armed = false; stable = 0
              const distance = spreadDistance(first, second)
              const amount = clamp((distance - 0.12) / 0.56, 0, 1)
              if (action === 'unfold') send({kind: 'unfold', amount})
              else if (action === 'particles' && current.current.particlesEnabled) send({ kind: 'spread', amount })
              else if (action === 'orbit' && lastSpread !== null) send({ kind: 'zoom', factor: clamp(lastSpread/distance, 0.94, 1.06) })
              lastSpread = distance
            } else if (hands.length === 1 && first) {
              lastSpread = null
              const hand = smoothPointer(last, first, elapsedMs)
              const next = pinchActive(pinched, hand.pinch)
              if (!next) { armed = true; stable = 0 }
              else if (armed) {
                stable += 1
                if (action === 'select' && stable === 3) send({ kind: 'pick', x: hand.x, y: hand.y })
                if (action === 'orbit' && stable > 3 && last) send({ kind: 'orbit', x: boundedOrbit(hand.x-last.x), y: boundedOrbit(hand.y-last.y) })
              }
              pinched = next
              last = hand
              setPointer(action === 'select' || action === 'orbit' ? { x: hand.x, y: hand.y, pinched: next } : null)
            } else reset()
          }
          timer = setTimeout(loop, 66)
        } catch {
          cancel()
          setStatus('error')
          setMessage('Hand tracking stopped. Use touch or mouse, or restart the camera.')
        }
      }
      loop()
    } catch {
      permissionPending = false
      if (cancelled) releaseOwner()
      if (!cancelled) { cancel(); setStatus('error'); setMessage('Camera permission or hand model unavailable. Touch and mouse still work.') }
    }
  }

  return (
    <>
    {pointer && <div aria-hidden="true" data-spatial-pointer className="pointer-events-none absolute inset-0 z-10">
      <span className={`absolute block h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${pointer.pinched ? 'border-cyan-200 bg-cyan-300/50' : 'border-white/80 bg-transparent'}`}
        style={{ left: `${pointer.x * 100}%`, top: `${pointer.y * 100}%` }} />
    </div>}
    {/* Centred in the band between the stage toolbar and the bottom controls, so it never covers either; the band itself lets drags through.
        Below 1024px the pill would sit on the body itself; camera gestures are a large-screen aid, so it shows there only,
        except while the camera runs, when Stop must stay reachable. */}
    <div
      data-pmd-unclamped="true"
      className={`dark pointer-events-none absolute bottom-14 right-3 top-16 z-20 flex max-w-[min(17.5rem,78%)] flex-col items-end justify-start text-xs text-slate-100${cameraActive ? '' : ' max-lg:hidden'}`}
      style={{ colorScheme: 'dark' }}
      data-spatial-hand-controls="v1"
    >
      <div className="pointer-events-auto flex gap-1.5">
        {cameraActive && <button type="button" data-pmd-native="true" className="min-h-10 cursor-pointer rounded-xl border border-rose-400/50 px-3 text-xs font-bold shadow-sm transition" style={{ backgroundColor: '#be123c', color: '#ffffff' }} onClick={stop}>Stop camera</button>}
        <button
          type="button"
          data-pmd-native="true"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="min-h-10 cursor-pointer rounded-xl border px-3.5 text-xs font-bold shadow-sm transition"
          style={{
            backgroundColor: open ? '#0b7a4b' : '#0a1019',
            borderColor: open ? '#34d399' : 'rgba(148, 197, 255, 0.32)',
            color: '#eef4ff',
          }}
        >
          Spatial{status === 'live' ? ' · camera on' : ''}
        </button>
      </div>
      {/* Collapsing keeps the camera and preview mounted so gestures run with the body unobstructed; Stop stays visible. */}
      <div hidden={!open}
        className="pointer-events-auto mt-2 min-h-0 max-h-[min(27rem,calc(100%-3.5rem))] w-full space-y-2.5 overflow-y-auto rounded-2xl border border-white/15 bg-[#090e16]/95 p-3 text-slate-100 shadow-2xl"
        style={{ colorScheme: 'dark' }}
      >
        <p className="text-[11px] leading-relaxed text-slate-300">
          Optional camera gestures. No headset. Visual reference only, never clinical measurement or control.
        </p>
        {/* Start only: the band above owns the one Stop control. */}
        {!cameraActive && (
          <button
            type="button"
            data-pmd-native="true"
            onClick={() => void start()}
            className="min-h-10 w-full cursor-pointer rounded-xl px-3 text-xs font-bold shadow-xs transition hover:opacity-95"
            style={{ backgroundColor: '#00a857', color: '#ffffff' }}
          >
            Start camera
          </button>
        )}
        <video ref={videoRef} muted playsInline className={status === 'live' ? 'w-full rounded-xl [transform:scaleX(-1)]' : 'hidden'} aria-label="Local mirrored camera preview" />
        {message && <p role="status" aria-live="polite" className="text-[11px] font-medium text-cyan-200">{message}</p>}
        <label className="block text-[11px] font-semibold text-slate-300">
          Atlas appearance
          <select
            value={representation}
            onChange={e => onRepresentation(e.target.value as AtlasRepresentation)}
            className="mt-1 block min-h-10 w-full rounded-xl border border-white/15 bg-[#101826] px-2.5 text-xs font-semibold text-slate-100"
          >
            <option value="surface">Anatomical surface</option>
            <option value="cyan">Transparent cyan surface</option>
            <option value="wireframe">Mesh wireframe</option>
          </select>
        </label>
        <label className="block text-[11px] font-semibold text-slate-300">
          <span className="flex justify-between">
            <span>Exploded view</span>
            <span className="tabular-nums text-cyan-300">{Math.round(unfold * 100)}%</span>
          </span>
          <input
            aria-label="Exploded view"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={unfold}
            onChange={e => onUnfold(Number(e.target.value))}
            className="mt-1 block w-full cursor-pointer"
            style={{ accentColor: '#22d3ee', colorScheme: 'dark' }}
          />
        </label>
        <label className="block text-[11px] font-semibold text-slate-300">
          Gesture mode
          <select
            value={mode}
            onChange={e => setMode(e.target.value as Mode)}
            className="mt-1 block min-h-10 w-full rounded-xl border border-white/15 bg-[#101826] px-2.5 text-xs font-semibold text-slate-100"
          >
            <option value="orbit">Pinch and drag / two-hand zoom</option>
            <option value="select">Open then pinch to inspect</option>
            <option value="unfold">Two-hand exploded view</option>
            <option value="particles">Two-hand particle spread</option>
          </select>
        </label>
        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs font-semibold text-slate-200">
          <input
            type="checkbox"
            checked={particles !== null}
            onChange={e => onParticles(e.target.checked ? 0 : null)}
            style={{ accentColor: '#22d3ee', colorScheme: 'dark' }}
          />
          <span>Atlas particle overlay</span>
        </label>
        {particles !== null && (
          <label className="block text-[11px] font-semibold text-slate-300">
            Particle spread
            <input
              aria-label="Particle spread"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={particles}
              onChange={e => onParticles(Number(e.target.value))}
              className="mt-1 block w-full cursor-pointer"
              style={{ accentColor: '#22d3ee', colorScheme: 'dark' }}
            />
          </label>
        )}
        <p className="text-[10px] leading-relaxed text-slate-400">
          Particles are sampled from visible reference geometry; spread is illustrative, not tissue deformation or CFD.
        </p>
      </div>
    </div>
    </>
  )
}
