import { useEffect, useRef, useState } from 'react'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import { boundedOrbit, clamp, pinchActive, readHand, spreadDistance, type HandSample } from './spatialGestureMath'

const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
export type SpatialCommand =
  | { kind: 'orbit'; x: number; y: number }
  | { kind: 'zoom'; factor: number }
  | { kind: 'pick'; x: number; y: number }
  | { kind: 'spread'; amount: number }
type Mode = 'orbit' | 'select' | 'particles'
type Props = { onCommand: (command: SpatialCommand) => void; particles: number | null; onParticles: (value: number | null) => void }

export default function SpatialHandControls({ onCommand, particles, onParticles }: Props) {
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<'off' | 'loading' | 'live' | 'error'>('off')
  const [message, setMessage] = useState('')
  const [mode, setMode] = useState<Mode>('orbit')
  const videoRef = useRef<HTMLVideoElement>(null)
  const cancelRef = useRef<() => void>(() => undefined)
  const current = useRef({ onCommand, mode })
  current.current = { onCommand, mode }

  function stop() {
    cancelRef.current()
    cancelRef.current = () => undefined
    setStatus('off')
    setMessage('')
  }
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) { cancelRef.current(); setStatus('off'); setMessage('Camera stopped when the tab was hidden.') }
    }
    document.addEventListener('visibilitychange', hidden)
    return () => { document.removeEventListener('visibilitychange', hidden); cancelRef.current() }
  }, [])

  async function start() {
    cancelRef.current()
    const video = videoRef.current
    if (!video || !navigator.mediaDevices?.getUserMedia) { setStatus('error'); setMessage('Camera unavailable. Touch and mouse still work.'); return }
    let cancelled = false
    let stream: MediaStream | null = null
    let model: { close(): void } | null = null
    let timer: ReturnType<typeof setTimeout> | null = null
    const cancel = () => {
      cancelled = true
      if (timer !== null) clearTimeout(timer)
      stream?.getTracks().forEach(track => track.stop())
      if (video.srcObject === stream) video.srcObject = null
      model?.close()
      model = null
    }
    cancelRef.current = cancel
    setStatus('loading')
    setMessage('Requesting camera and loading the local hand model…')
    try {
      const acquired = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } } })
      if (cancelled) { acquired.getTracks().forEach(track => track.stop()); return }
      stream = acquired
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
      const reset = () => { last = null; pinched = false; armed = false; stable = 0; lastSpread = null }
      const loop = () => {
        if (cancelled) return
        try {
          if (!stream?.getVideoTracks().some(track => track.readyState === 'live')) throw Error('Camera stopped')
          if (video.readyState >= 2 && video.currentTime !== lastVideo) {
            lastVideo = video.currentTime
            const { mode: action, onCommand: send } = current.current
            if (action !== lastMode) { reset(); lastMode = action }
            const hands = detector.detectForVideo(video, performance.now()).landmarks.map(readHand).filter((hand): hand is HandSample => hand !== null)
            if (hands.length === 2) {
              last = null; pinched = false; armed = false; stable = 0
              const distance = spreadDistance(hands[0], hands[1])
              if (action === 'particles') send({ kind: 'spread', amount: clamp((distance - 0.12)/0.56, 0, 1) })
              else if (action === 'orbit' && lastSpread !== null) send({ kind: 'zoom', factor: clamp(lastSpread/distance, 0.94, 1.06) })
              lastSpread = distance
            } else if (hands.length === 1) {
              lastSpread = null
              const hand = hands[0]
              const next = pinchActive(pinched, hand.pinch)
              if (!next) { armed = true; stable = 0 }
              else if (armed) {
                stable += 1
                if (action === 'select' && stable === 3) send({ kind: 'pick', x: hand.x, y: hand.y })
                if (action === 'orbit' && stable > 3 && last) send({ kind: 'orbit', x: boundedOrbit(hand.x-last.x), y: boundedOrbit(hand.y-last.y) })
              }
              pinched = next
              last = hand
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
      if (!cancelled) { cancel(); setStatus('error'); setMessage('Camera permission or hand model unavailable. Touch and mouse still work.') }
    }
  }

  return (
    <div className="absolute right-2 top-2 z-20 max-w-[min(15rem,80%)] text-xs text-white" data-spatial-hand-controls="v1">
      <button type="button" aria-expanded={open} className="min-h-11 rounded-lg border border-cyan-300/40 bg-black/85 px-3 font-semibold" onClick={() => { if (open) stop(); setOpen(!open) }}>Spatial{status === 'live' ? ' · camera on' : ''}</button>
      {open && <div className="mt-1 max-h-[55vh] space-y-2 overflow-auto rounded-lg border border-white/20 bg-black/95 p-2">
        <p>Optional camera gestures. No headset. This is a visual reference, not a clinical measurement or surgical control.</p>
        <button type="button" className="min-h-11 w-full rounded border border-white/30 px-2" onClick={() => status === 'live' || status === 'loading' ? stop() : void start()}>{status === 'live' || status === 'loading' ? 'Stop camera' : 'Start camera'}</button>
        <video ref={videoRef} muted playsInline className={status === 'live' ? 'w-full rounded [transform:scaleX(-1)]' : 'hidden'} aria-label="Local mirrored camera preview" />
        <p role="status" aria-live="polite">{message}</p>
        <label className="block">Gesture mode
          <select value={mode} className="mt-1 min-h-11 w-full rounded bg-neutral-900 p-1" onChange={e => setMode(e.target.value as Mode)}>
            <option value="orbit">Pinch and drag / two-hand zoom</option>
            <option value="select">Open then pinch to inspect</option>
            <option value="particles">Two-hand particle spread</option>
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={particles !== null} onChange={e => onParticles(e.target.checked ? 0 : null)} /> Atlas particle overlay</label>
        {particles !== null && <label className="block">Particle spread
          <input aria-label="Particle spread" type="range" min={0} max={1} step={0.01} value={particles} className="block w-full" onChange={e => onParticles(Number(e.target.value))} />
        </label>}
        <p className="text-neutral-300">Particles are sampled from visible reference geometry; spread is illustrative, not tissue deformation or CFD.</p>
      </div>}
    </div>
  )
}
