import { useEffect, useMemo, useRef, useState } from 'react'
import {
  analyzeDistalTrajectory,
  analyzeMovementSequence,
  compareBiomechanicsSessions,
  jointAngleDeg,
  SPORT_BIOMECHANICS_REGISTRY,
  type BiomechanicsSessionSnapshot,
  type PoseKeyframe,
  type SportBiomechanicsId,
  type Vec3,
} from '../../domains/personal-health/engine/universalBiomechanicsEngine'

const SPORT_IDS: readonly SportBiomechanicsId[] = ['running', 'tennis', 'football', 'basketball', 'swimming', 'cycling', 'strength', 'padel', 'golf']
const SESSION_HISTORY_KEY = 'panacea.sports.biomechanics.sessions.v1'

function readSavedSessions(): BiomechanicsSessionSnapshot[] {
  try {
    const raw = window.localStorage.getItem(SESSION_HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.slice(0, 24) : []
  } catch {
    return []
  }
}

type JointPinKey = 'a' | 'b' | 'c'

interface PinnedSample {
  id: number
  timestampSec: number
  a: { x: number; y: number }
  b: { x: number; y: number }
  c: { x: number; y: number }
}

const JOINT_LABELS: Record<'upper' | 'lower', Record<JointPinKey, string>> = {
  upper: { a: '1. Shoulder', b: '2. Elbow (vertex)', c: '3. Wrist' },
  lower: { a: '1. Hip', b: '2. Knee (vertex)', c: '3. Ankle' },
}

export function UniversalVideoCoachAnalyzer() {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const objectUrlRef = useRef<string | null>(null)

  const [sportId, setSportId] = useState<SportBiomechanicsId>('tennis')
  const [consented, setConsented] = useState(false)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [videoMeta, setVideoMeta] = useState({ durationSec: 0, widthPx: 0, heightPx: 0, fps: 30 })
  const [currentTime, setCurrentTime] = useState(0)
  const [playbackRate, setPlaybackRate] = useState<0.25 | 0.5 | 1>(0.5)
  const [draftPins, setDraftPins] = useState<Partial<Record<JointPinKey, { x: number; y: number }>>>({})
  const [samples, setSamples] = useState<PinnedSample[]>([])
  const [savedSessions, setSavedSessions] = useState<BiomechanicsSessionSnapshot[]>(() => readSavedSessions())

  const spec = SPORT_BIOMECHANICS_REGISTRY[sportId]
  const isUpper = sportId === 'tennis' || sportId === 'padel' || sportId === 'golf' || sportId === 'swimming' || sportId === 'basketball'
  const pinNames = JOINT_LABELS[isUpper ? 'upper' : 'lower']

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
    }
  }, [])

  const handleVideoFile = (file: File | undefined) => {
    if (!file) return
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
    const url = URL.createObjectURL(file)
    objectUrlRef.current = url
    setVideoUrl(url)
    setDraftPins({})
    setSamples([])
    setCurrentTime(0)
  }

  const clearVideo = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
    setVideoUrl(null)
    setDraftPins({})
    setSamples([])
    setVideoMeta({ durationSec: 0, widthPx: 0, heightPx: 0, fps: 30 })
  }

  const stepFrame = (deltaFrames: number) => {
    const v = videoRef.current
    if (!v) return
    v.pause()
    const next = Math.max(0, Math.min(v.duration || 0, v.currentTime + deltaFrames / 30))
    v.currentTime = next
    setCurrentTime(next)
  }

  const handleOverlayClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!videoUrl) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = Number(((e.clientX - rect.left) / Math.max(1, rect.width)).toFixed(4))
    const y = Number(((e.clientY - rect.top) / Math.max(1, rect.height)).toFixed(4))
    const nextKey: JointPinKey = !draftPins.a ? 'a' : !draftPins.b ? 'b' : 'c'
    const updated = { ...draftPins, [nextKey]: { x, y } }
    if (updated.a && updated.b && updated.c) {
      const ts = Number((videoRef.current?.currentTime ?? currentTime).toFixed(3))
      setSamples((prev) => [...prev, { id: Date.now(), timestampSec: ts, a: updated.a!, b: updated.b!, c: updated.c! }])
      setDraftPins({})
    } else {
      setDraftPins(updated)
    }
  }

  const keyframes = useMemo<PoseKeyframe[]>(() => {
    const z0 = (p: { x: number; y: number }): Vec3 => ({ x: p.x, y: p.y, z: 0 })
    const def: Vec3 = { x: 0.5, y: 0.5, z: 0 }
    return samples.map((s) => (
      isUpper
        ? { timestampSec: s.timestampSec, shoulder: z0(s.a), elbow: z0(s.b), wrist: z0(s.c), hip: def, knee: def, ankle: def }
        : { timestampSec: s.timestampSec, shoulder: def, elbow: def, wrist: def, hip: z0(s.a), knee: z0(s.b), ankle: z0(s.c) }
    ))
  }, [samples, isUpper])

  const report = useMemo(() => analyzeMovementSequence(sportId, keyframes, {
    durationSec: videoMeta.durationSec,
    widthPx: videoMeta.widthPx,
    heightPx: videoMeta.heightPx,
    fps: videoMeta.fps,
    meanLandmarkVisibility01: samples.length >= 2 ? 0.92 : 0,
  }), [sportId, keyframes, videoMeta, samples.length])

  const trajectory = useMemo(
    () => analyzeDistalTrajectory(keyframes, isUpper ? 'upper' : 'lower'),
    [keyframes, isUpper],
  )

  const currentSnapshot = useMemo<BiomechanicsSessionSnapshot | null>(() => {
    if (report.quality.abstain || report.rangeOfMotionDeg === null || report.peakAngularVelocityDegPerSec === null || report.primaryJointAnglesDeg.length === 0) {
      return null
    }
    const meanAngle = report.primaryJointAnglesDeg.reduce((a, b) => a + b, 0) / report.primaryJointAnglesDeg.length
    return {
      id: `bio_${sportId}_${samples.length}`,
      sportId,
      recordedAtIso: new Date().toISOString(),
      rangeOfMotionDeg: report.rangeOfMotionDeg,
      peakAngularVelocityDegPerSec: report.peakAngularVelocityDegPerSec,
      meanPrimaryAngleDeg: Number(meanAngle.toFixed(2)),
      straightness01: trajectory.straightness01,
      sampleCount: samples.length,
    }
  }, [report, sportId, samples.length, trajectory.straightness01])

  const priorSportSession = useMemo(
    () => savedSessions.find((s) => s.sportId === sportId) ?? null,
    [savedSessions, sportId],
  )

  const longitudinalDelta = useMemo(() => {
    if (!priorSportSession || !currentSnapshot) return null
    return compareBiomechanicsSessions(priorSportSession, currentSnapshot)
  }, [priorSportSession, currentSnapshot])

  const saveCurrentSession = () => {
    if (!currentSnapshot) return
    const entry: BiomechanicsSessionSnapshot = { ...currentSnapshot, id: `bio_${Date.now()}` }
    const next = [entry, ...savedSessions].slice(0, 24)
    setSavedSessions(next)
    try { window.localStorage.setItem(SESSION_HISTORY_KEY, JSON.stringify(next)) } catch { /* ignore storage quota */ }
  }

  const latestSample = samples[samples.length - 1]
  const latestAngle = latestSample
    ? jointAngleDeg({ ...latestSample.a, z: 0 }, { ...latestSample.b, z: 0 }, { ...latestSample.c, z: 0 })
    : null

  return (
    <section
      data-universal-video-coach="v1"
      data-for-you-clinical-isolation="isolated-from-emr"
      className="dark rounded-3xl border border-white/10 bg-slate-950 p-4 text-white sm:p-5"
      aria-label="Unified Video Biomechanics and AI Coach Analyzer"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
            Unified Video Biomechanics · Nonclinical AI Coach
          </div>
          <h3 className="mt-1 text-base font-extrabold text-white">
            {spec.label} · On-Device Kinematic Analyzer
          </h3>
          <p className="mt-1 text-xs text-slate-300">
            100% on-device video playback &amp; exact joint-angle math (θ = arccos[(u·v)/(‖u‖‖v‖)]). Raw video stays ephemeral in browser memory and never enters AI-EMR or SATUSEHAT.
          </p>
        </div>
        <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-200">
          {spec.maturityStatus === 'validated_kinematics' ? 'Validated Kinematics' : 'Configurable Adapter'}
        </span>
      </div>

      {/* Sport Registry Selector */}
      <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Choose sport">
        {SPORT_IDS.map((id) => {
          const active = id === sportId
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => { setSportId(id); setDraftPins({}); setSamples([]) }}
              className={`min-h-10 rounded-xl border px-3 text-xs font-bold transition ${
                active
                  ? 'border-cyan-400 bg-cyan-500/20 text-white'
                  : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {SPORT_BIOMECHANICS_REGISTRY[id].label.split(' ')[0]}
            </button>
          )
        })}
      </div>

      {/* Camera Setup & Explicit Consent */}
      <div className="mt-3 rounded-2xl border border-white/10 bg-white/5 p-3 text-xs">
        <div className="font-bold text-amber-300">Recording Guidance · {spec.phases.join(' → ')}</div>
        <p className="mt-1 text-slate-300">{spec.cameraSetupGuidance}</p>
        <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-slate-200">
          <input
            type="checkbox"
            checked={consented}
            onChange={(e) => setConsented(e.target.checked)}
            className="h-4 w-4 accent-emerald-400"
          />
          <span>I confirm this recording is authorized for ephemeral on-device sports biomechanics only (not medical diagnosis or EMR).</span>
        </label>
      </div>

      {/* Video Stage + Synchronized Interactive Landmark Pinning Overlay */}
      <div className="mt-3 grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/15 bg-black">
            {videoUrl ? (
              <>
                <video
                  ref={videoRef}
                  src={videoUrl}
                  playsInline
                  controls
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget
                    v.playbackRate = playbackRate
                    setVideoMeta({ durationSec: v.duration || 0, widthPx: v.videoWidth || 0, heightPx: v.videoHeight || 0, fps: 30 })
                  }}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  className="h-full w-full object-contain"
                />
                <svg
                  viewBox="0 0 1 1"
                  preserveAspectRatio="none"
                  onClick={handleOverlayClick}
                  className="absolute inset-0 h-full w-full cursor-crosshair"
                  aria-label="Tap 3 joint landmarks on video frame to measure joint angle"
                >
                  {trajectory.points.length >= 2 && (
                    <polyline
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="0.006"
                      strokeDasharray="0.015 0.01"
                      points={trajectory.points.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                    />
                  )}
                  {latestSample && (
                    <>
                      <line x1={latestSample.a.x} y1={latestSample.a.y} x2={latestSample.b.x} y2={latestSample.b.y} stroke="#22d3ee" strokeWidth="0.008" />
                      <line x1={latestSample.b.x} y1={latestSample.b.y} x2={latestSample.c.x} y2={latestSample.c.y} stroke="#34d399" strokeWidth="0.008" />
                      <circle cx={latestSample.a.x} cy={latestSample.a.y} r="0.014" fill="#22d3ee" />
                      <circle cx={latestSample.b.x} cy={latestSample.b.y} r="0.016" fill="#fbbf24" />
                      <circle cx={latestSample.c.x} cy={latestSample.c.y} r="0.014" fill="#34d399" />
                    </>
                  )}
                  {draftPins.a && <circle cx={draftPins.a.x} cy={draftPins.a.y} r="0.016" fill="#f43f5e" />}
                  {draftPins.b && <circle cx={draftPins.b.x} cy={draftPins.b.y} r="0.016" fill="#f59e0b" />}
                </svg>
              </>
            ) : (
              <div className="grid h-full place-items-center p-4 text-center text-xs text-slate-400">
                Tick consent above, then load a local movement clip (.mp4 / .mov / .webm) to scrub frame-by-frame and measure real joint angles.
              </div>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <label className={`inline-flex min-h-11 items-center rounded-xl px-3.5 text-xs font-black transition ${consented ? 'cursor-pointer bg-emerald-500 text-black hover:bg-emerald-400' : 'cursor-not-allowed bg-white/10 text-slate-400'}`}>
              Upload / Record Video
              <input
                type="file"
                accept="video/*"
                disabled={!consented}
                className="sr-only"
                onChange={(e) => handleVideoFile(e.target.files?.[0])}
              />
            </label>
            {videoUrl && (
              <>
                <button type="button" onClick={() => stepFrame(-1)} className="min-h-11 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-bold text-white">−1 Frame</button>
                <button type="button" onClick={() => stepFrame(1)} className="min-h-11 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-bold text-white">+1 Frame</button>
                {([0.25, 0.5, 1] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => { setPlaybackRate(r); if (videoRef.current) videoRef.current.playbackRate = r }}
                    className={`min-h-11 rounded-xl border px-2.5 text-xs font-bold ${playbackRate === r ? 'border-cyan-400 bg-cyan-500/20 text-white' : 'border-white/10 text-slate-300'}`}
                  >
                    {r}×
                  </button>
                ))}
                <button type="button" onClick={clearVideo} className="min-h-11 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 text-xs font-bold text-rose-200">Clear Video</button>
              </>
            )}
          </div>
          {videoUrl && (
            <p className="mt-1.5 text-[11px] text-cyan-200">
              Pause &amp; click directly on video: <b>{!draftPins.a ? pinNames.a : !draftPins.b ? pinNames.b : pinNames.c}</b> · Samples pinned: {samples.length} {latestAngle !== null ? `· Latest θ = ${latestAngle}°` : ''}
            </p>
          )}
        </div>

        {/* Deterministic Measurements & Evidence-Chain Coaching Panel */}
        <aside className="flex flex-col gap-2.5 rounded-2xl border border-white/10 bg-white/5 p-3.5 text-xs lg:col-span-5">
          <div className="font-bold uppercase tracking-wider text-cyan-300">Measured Kinematics (2D Monocular)</div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-white/10 bg-slate-900 p-2.5">
              <div className="text-[10px] text-slate-400">{spec.referenceRanges.primaryJointLabel}</div>
              <div className="mt-0.5 text-base font-black text-white">
                {report.minPrimaryAngleDeg !== null && report.maxPrimaryAngleDeg !== null
                  ? `${report.minPrimaryAngleDeg}°–${report.maxPrimaryAngleDeg}°`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900 p-2.5">
              <div className="text-[10px] text-slate-400">ROM / Peak ω</div>
              <div className="mt-0.5 text-base font-black text-emerald-300">
                {report.rangeOfMotionDeg !== null ? `${report.rangeOfMotionDeg}° · ${Math.abs(report.peakAngularVelocityDegPerSec ?? 0)}°/s` : '—'}
              </div>
            </div>
          </div>

          {report.quality.abstain ? (
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-2.5 text-amber-100">
              <div className="font-bold">Abstained — More Measurement Evidence Needed</div>
              <ul className="mt-1 list-disc pl-4 text-[11px]">
                {report.quality.issues.map((iss, i) => <li key={i}>{iss}</li>)}
              </ul>
            </div>
          ) : (
            report.observations.map((obs, idx) => (
              <div key={idx} className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-2.5">
                <div className="font-bold text-emerald-200">{obs.measurementLabel}: {obs.measuredValue} (@ {obs.timestampSec.toFixed(2)}s)</div>
                <p className="mt-1 text-slate-200">{obs.observation}</p>
                <p className="mt-1 text-[11px] text-cyan-200"><b>Drill:</b> {obs.drill}</p>
                <p className="mt-1 text-[10px] text-slate-400">{obs.confidenceNote}</p>
              </div>
            ))
          )}

          {trajectory.points.length >= 2 && (
            <div data-sports-trajectory="v1" className="rounded-xl border border-cyan-400/25 bg-cyan-500/10 p-2.5 text-[11px] text-cyan-100">
              <div className="font-bold">Distal Trajectory ({trajectory.landmark})</div>
              <div className="mt-0.5 font-mono text-[10.5px]">
                Efficiency {trajectory.straightness01 !== null ? `${Math.round(trajectory.straightness01 * 100)}%` : '—'} · Peak speed {trajectory.peakSpeedNormPerSec !== null ? `${trajectory.peakSpeedNormPerSec.toFixed(2)} norm/s` : '—'} · Path {trajectory.pathLengthNorm !== null ? trajectory.pathLengthNorm.toFixed(3) : '—'}
              </div>
            </div>
          )}

          {currentSnapshot && (
            <div data-sports-longitudinal="v1" className="space-y-1.5 rounded-xl border border-white/10 bg-slate-900 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-200">Longitudinal Session Tracking</span>
                <button
                  type="button"
                  onClick={saveCurrentSession}
                  className="min-h-11 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 text-[11px] font-bold text-emerald-200"
                >
                  Save Session
                </button>
              </div>
              {longitudinalDelta && longitudinalDelta.ok && (
                <div className="font-mono text-[10.5px] text-emerald-300">
                  vs prior {sportId}: ROM {longitudinalDelta.deltaRomDeg >= 0 ? '+' : ''}{longitudinalDelta.deltaRomDeg}° · Peak ω {longitudinalDelta.deltaPeakOmegaDegPerSec >= 0 ? '+' : ''}{longitudinalDelta.deltaPeakOmegaDegPerSec}°/s
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-slate-900/70 p-2.5 text-[10.5px] text-slate-400">
            <b className="text-slate-200">Not measured from ordinary video:</b> {spec.requiresAdditionalSensors.join('; ')}.
          </div>
        </aside>
      </div>
    </section>
  )
}

export default UniversalVideoCoachAnalyzer
