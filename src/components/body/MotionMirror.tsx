import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { clearArmDays, readArmDays, saveArmDay } from '../../domains/personal-health/adapters/armRaiseStorage'
import { changeOf, heightOf, highestHeld, lowerSide, readArms, type ArmDay, type Arms, type Look, type Raise, type Reading } from '../../domains/personal-health/engine/armRaise'
import { POSE_LANDMARK as L, type PoseFrame } from '../../domains/personal-health/engine/poseVideoKinematics'
import { getLang, tr } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { useBahasa } from '../../lib/useBahasa'

const MEASURE_MS = 10_000
const LOOK_WORD: Record<Look, string> = {
  nobody: 'Stand in front of the camera', 'step-back': 'Step back until your hips show', 'face-camera': 'Face the camera', ready: 'Slowly raise both arms as high as you can',
}
const HEIGHT_WORD = { overhead: 'Above your head', 'above-shoulder': 'Above your shoulder', shoulder: 'As high as your shoulder', 'below-shoulder': 'Below your shoulder' }
const CHANGE_WORD = { higher: 'Higher than {day}', lower: 'Lower than {day}', same: 'The same as {day}' }
const SIDES = ['left', 'right'] as const
const SIDE_WORD = { left: 'Left arm', right: 'Right arm' }
const big: CSSProperties = { display: 'block', width: '100%', minHeight: 56, borderRadius: 14, padding: '14px 16px', fontSize: 18, fontWeight: 700, textAlign: 'center', color: '#fff', background: '#1d4ed8' }

const todayKey = () => new Date().toLocaleDateString('sv')
const sayDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(getLang() === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'long' })

/** Lines over the camera picture. The canvas is mirrored together with the video, so no text is drawn here. */
function drawArms(canvas: HTMLCanvasElement, video: HTMLVideoElement, frame: PoseFrame, ready: boolean) {
  const g = canvas.getContext('2d')
  if (!g) return
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  if (!frame.image) return
  const at = (i: number): [number, number] => [frame.image![i].x * canvas.width, frame.image![i].y * canvas.height]
  g.lineWidth = Math.max(6, canvas.width / 70)
  g.lineCap = 'round'
  for (const [a, b, arm] of [[L.leftHip, L.leftShoulder, 0], [L.rightHip, L.rightShoulder, 0], [L.leftShoulder, L.rightShoulder, 0], [L.leftHip, L.rightHip, 0],
    [L.leftShoulder, L.leftElbow, 1], [L.leftElbow, L.leftWrist, 1], [L.rightShoulder, L.rightElbow, 1], [L.rightElbow, L.rightWrist, 1]]) {
    g.strokeStyle = !ready ? '#fbbf24' : arm ? '#4ade80' : '#ffffffaa'
    g.beginPath(); g.moveTo(...at(a)); g.lineTo(...at(b)); g.stroke()
  }
}

/** A figure seen as in a mirror: today's arms bright, the earlier day's arms pale behind them. */
function ArmFigure({ now, before }: { now: Arms; before?: Arms }) {
  const arm = (side: 'left' | 'right', angle: number) => {
    const turn = (angle * Math.PI) / 180, x = side === 'left' ? 78 : 122
    return { x1: x, y1: 74, x2: x + (side === 'left' ? -1 : 1) * Math.sin(turn) * 62, y2: 74 + Math.cos(turn) * 62 }
  }
  return (
    <svg viewBox="0 0 200 210" role="img" aria-label={SIDES.map((side) => `${tr(SIDE_WORD[side])}: ${now[side]}°`).join('. ')} style={{ display: 'block', width: '100%', maxWidth: 280, margin: '0 auto' }}>
      <circle cx="100" cy="40" r="19" fill="#94a3b8" />
      <path d="M78 74 H122 L116 142 H84 Z M88 142 L86 206 M112 142 L114 206" fill="#94a3b8" stroke="#94a3b8" strokeWidth="14" strokeLinejoin="round" strokeLinecap="round" />
      {before && SIDES.map((side) => <line key={side} {...arm(side, before[side])} stroke="#cbd5e1" strokeOpacity="0.4" strokeWidth="13" strokeLinecap="round" />)}
      {SIDES.map((side) => <line key={side} data-arm={side} {...arm(side, now[side])} stroke="#4ade80" strokeWidth="13" strokeLinecap="round" />)}
    </svg>
  )
}

/** Stand in front of the phone, raise both arms: it reads how high each arm goes and remembers it for next time. */
export function MotionMirror() {
  useBahasa()
  const { account, activePatient } = useStore()
  const owner = `${account?.id ?? 'guest'}:${activePatient?.id ?? ''}`
  const today = todayKey()
  const [days, setDays] = useState<ArmDay[]>(() => readArmDays(owner))
  const [stage, setStage] = useState<'start' | 'opening' | 'live' | 'done' | 'no-camera' | 'no-model' | 'unclear'>('start')
  const [look, setLook] = useState<Look>('nobody')
  const [live, setLive] = useState<Arms | null>(null)
  const [left, setLeft] = useState(1)
  const [result, setResult] = useState<Raise | null>(null)
  const [refused, setRefused] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stop = useRef<AbortController | null>(null)

  useEffect(() => {
    const hide = () => { if (document.hidden && stop.current) { stop.current.abort(); setStage('start') } }
    document.addEventListener('visibilitychange', hide)
    return () => { document.removeEventListener('visibilitychange', hide); stop.current?.abort() }
  }, [])

  async function start() {
    stop.current?.abort()
    const control = new AbortController()
    stop.current = control
    setStage('opening'); setLook('nobody'); setLive(null); setLeft(1); setRefused(false)
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } })
    } catch { if (!control.signal.aborted) setStage('no-camera'); return }
    const release = () => stream.getTracks().forEach((track) => track.stop())
    control.signal.addEventListener('abort', release)
    if (control.signal.aborted || !video.current) return release()
    const picture = video.current
    const readings: Reading[] = []
    let first: number | null = null
    try {
      picture.srcObject = stream
      await picture.play()
      const { watchPose } = await import('../../domains/personal-health/adapters/poseLandmarkerVideo')
      await watchPose(picture, control.signal, (frame) => {
        const seen = readArms(frame, picture.videoWidth, picture.videoHeight)
        const ms = frame.timestampSec * 1000
        setStage('live'); setLook(seen.look); setLive(seen.raise && seen.raise.arms)
        if (canvas.current) drawArms(canvas.current, picture, frame, seen.look === 'ready')
        if (seen.raise) { first ??= ms; readings.push({ ms, ...seen.raise }) }
        if (first === null) return
        setLeft(Math.max(0, 1 - (ms - first) / MEASURE_MS))
        if (ms - first < MEASURE_MS) return
        control.abort()
        const held = highestHeld(readings)
        if (!held) { setStage('unclear'); return }
        const saved = saveArmDay(owner, { day: todayKey(), ...held.arms })
        setRefused(!saved)
        if (saved) setDays(saved)
        setResult(held); setStage('done')
      })
    } catch { if (!control.signal.aborted) { control.abort(); setStage('no-model') } }
  }

  const before = [...days].reverse().find((e) => e.day !== today)
  const showing = stage === 'opening' || stage === 'live'
  const weaker = result && lowerSide(result.arms)

  return (
    <main aria-labelledby="mirror-title" className="mx-auto w-full max-w-3xl px-4 py-4 pb-28" data-pmd-unclamped="true" data-pmd-liquid="off">
      <h2 id="mirror-title" className="text-2xl font-bold tracking-tight" style={{ margin: '0 0 12px', color: 'var(--text-primary)' }}>{tr('How high do your arms go?')}</h2>
      <section style={{ borderRadius: 18, padding: 16, background: '#0b1016', color: '#fff' }}>
        <div style={{ display: showing ? 'block' : 'none', position: 'relative', overflow: 'hidden', borderRadius: 14, background: '#000' }}>
          <video ref={video} muted playsInline style={{ display: 'block', width: '100%', maxHeight: '60vh', objectFit: 'contain', transform: 'scaleX(-1)' }} />
          <canvas ref={canvas} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', transform: 'scaleX(-1)' }} />
          {live && SIDES.map((side) => <strong key={side} data-live={side} style={{ position: 'absolute', top: 10, [side]: 12, fontSize: 30, textShadow: '0 1px 6px #000' }}>{Math.round(live[side])}°</strong>)}
        </div>
        {showing && (
          <>
            <p role="status" style={{ margin: '12px 0 8px', fontSize: 20, fontWeight: 700 }}>{stage === 'opening' ? tr('Opening the camera…') : tr(LOOK_WORD[look])}</p>
            <div style={{ height: 12, borderRadius: 6, background: '#1e293b', overflow: 'hidden' }}><div style={{ width: `${(1 - left) * 100}%`, height: '100%', background: '#4ade80' }} /></div>
            <button type="button" data-pmd-native="true" onClick={() => { stop.current?.abort(); setStage('start') }} style={{ ...big, marginTop: 12, background: '#1e293b' }}>{tr('Stop')}</button>
          </>
        )}
        {!showing && stage !== 'done' && (
          <>
            <ArmFigure now={{ left: 165, right: 165 }} before={{ left: 12, right: 12 }} />
            {stage === 'no-camera' && <p role="alert" style={{ margin: '12px 0 0' }}>{tr('The camera is closed. Allow it in the browser, then try again.')}</p>}
            {stage === 'no-model' && <p role="alert" style={{ margin: '12px 0 0' }}>{tr('The body reader did not load. Check the connection, then try again.')}</p>}
            {stage === 'unclear' && <p role="alert" style={{ margin: '12px 0 0' }}>{tr('Not clear enough to measure. Try a brighter place.')}</p>}
            <p style={{ margin: '12px 0', fontSize: 16, color: '#cbd5e1' }}>{tr('Put the phone upright, step back two paces. Stop if it hurts.')}</p>
            <button type="button" data-pmd-native="true" onClick={start} style={big}>{stage === 'start' ? tr('Start') : tr('Again')}</button>
            <p style={{ margin: '10px 0 0', fontSize: 14, color: '#cbd5e1' }}>{tr('The video is not stored or sent.')}</p>
          </>
        )}
        {stage === 'done' && result && (
          <div data-arm-result>
            <ArmFigure now={result.arms} before={before} />
            {SIDES.map((side) => (
              <div key={side} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '12px 0', borderTop: '1px solid #1e293b' }}>
                <div>
                  <div style={{ color: '#cbd5e1', fontSize: 14 }}>{tr(SIDE_WORD[side])}</div>
                  <strong style={{ fontSize: 19 }}>{tr(HEIGHT_WORD[heightOf(result.reach[side])])}</strong>
                  {before && <div style={{ fontSize: 15 }}>{tr(CHANGE_WORD[changeOf(before[side], result.arms[side])]).replace('{day}', sayDay(before.day))}</div>}
                </div>
                <span style={{ fontSize: 22, color: '#cbd5e1' }}>{result.arms[side]}°</span>
              </div>
            ))}
            {weaker && <p style={{ margin: '4px 0 0', fontSize: 16, color: '#fde68a' }}>{tr(weaker === 'left' ? 'Your left arm goes less high than your right.' : 'Your right arm goes less high than your left.')}</p>}
            {refused && <p role="alert" style={{ margin: '8px 0 0' }}>{tr('Not saved. This device refused.')}</p>}
            <a href="tel:119" style={{ ...big, marginTop: 12, background: '#b91c1c', whiteSpace: 'normal' }}>{tr('One arm suddenly weak, face drooping or speech slurred? Call 119')}</a>
            <button type="button" data-pmd-native="true" onClick={start} style={{ ...big, marginTop: 10 }}>{tr('Again')}</button>
            <p style={{ margin: '10px 0 0', fontSize: 14, color: '#cbd5e1' }}>{tr('A camera estimate, not a medical test. Small differences are called the same.')}</p>
          </div>
        )}
      </section>
      {days.length > 0 && !showing && <button type="button" data-pmd-native="true" onClick={() => { if (clearArmDays(owner)) { setDays([]); setResult(null); setStage('start') } }} className="mt-3 min-h-[48px] w-full text-base font-semibold" style={{ color: 'var(--text-primary)' }}>{tr('Delete my arm records')}</button>}
      <Link to="/tubuh" className="mt-1 flex min-h-[48px] items-center justify-center text-base font-semibold" style={{ color: 'var(--text-primary)' }}>{tr('Back to my body')}</Link>
    </main>
  )
}
