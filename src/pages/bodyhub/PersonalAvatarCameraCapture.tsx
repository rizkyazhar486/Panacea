import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { IconCheck, IconInfo, IconVideo } from '../../components/icons'
import { FloatingIconPopover } from '../../components/ui/FloatingIconPopover'
import {
  PERSONAL_AVATAR_CAPTURE_VIEWS,
  PERSONAL_AVATAR_TRUTH_BOUNDARY,
  type PersonalAvatarCaptureViewId,
} from '../../lib/personalAvatar'

const Img2ThreeJsTwinViewport = lazy(() => import('./Img2ThreeJsTwinViewport'))

export interface CapturedPersonalAvatarFrame {
  viewId: PersonalAvatarCaptureViewId
  blob: Blob
  previewUrl: string
  capturedAt: string
  width: number
  height: number
}

interface PersonalAvatarCameraCaptureProps {
  subjectId?: string
  embedded?: boolean
  onScanReady?: (input: {
    subjectId: string | null
    frames: CapturedPersonalAvatarFrame[]
    source: 'monocular-rgb-multiframe'
  }) => void
}

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

export default function PersonalAvatarCameraCapture({
  subjectId,
  embedded = false,
  onScanReady,
}: PersonalAvatarCameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const cancelledRef = useRef(false)
  const previewsRef = useRef<CapturedPersonalAvatarFrame[]>([])

  const [frames, setFrames] = useState<CapturedPersonalAvatarFrame[]>([])
  const [activeIndex, setActiveIndex] = useState(0)
  const [phase, setPhase] = useState<'idle' | 'permission' | 'capturing' | 'ready' | 'error'>('idle')
  const [message, setMessage] = useState('One RGB camera · guided multi-view scan')
  const [error, setError] = useState('')
  const [showCadTwin, setShowCadTwin] = useState(false)
  const [showNotice, setShowNotice] = useState(false)
  const noticeBtnRef = useRef<HTMLButtonElement>(null)

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }

  function clearPreviews() {
    for (const frame of previewsRef.current) URL.revokeObjectURL(frame.previewUrl)
    previewsRef.current = []
    setFrames([])
  }

  useEffect(() => {
    cancelledRef.current = false
    return () => {
      cancelledRef.current = true
      stopCamera()
      for (const frame of previewsRef.current) URL.revokeObjectURL(frame.previewUrl)
      previewsRef.current = []
    }
  }, [])

  async function ensureCamera() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera capture is not supported in this browser.')
    if (streamRef.current) return
    setPhase('permission')
    setMessage('Allow camera access to begin the private scan.')
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    })
    if (cancelledRef.current) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }
    streamRef.current = stream
    const video = videoRef.current
    if (!video) throw new Error('Camera preview is unavailable.')
    video.srcObject = stream
    await video.play()
  }

  async function captureFrame(viewId: PersonalAvatarCaptureViewId): Promise<CapturedPersonalAvatarFrame> {
    const video = videoRef.current
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) throw new Error('Camera frame is not ready.')
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('Camera frame renderer is unavailable.')
    context.drawImage(video, 0, 0, canvas.width, canvas.height)

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('Unable to capture camera frame.'))), 'image/jpeg', 0.92)
    })
    return {
      viewId,
      blob,
      previewUrl: URL.createObjectURL(blob),
      capturedAt: new Date().toISOString(),
      width: canvas.width,
      height: canvas.height,
    }
  }

  async function runGuidedScan() {
    if (phase === 'capturing' || phase === 'permission') return
    setError('')
    clearPreviews()
    try {
      await ensureCamera()
      if (cancelledRef.current) return
      setPhase('capturing')
      const collected: CapturedPersonalAvatarFrame[] = []
      for (let index = 0; index < PERSONAL_AVATAR_CAPTURE_VIEWS.length; index += 1) {
        if (cancelledRef.current) return
        const view = PERSONAL_AVATAR_CAPTURE_VIEWS[index]
        setActiveIndex(index)
        setMessage(view.instruction)
        await sleep(index === 0 ? 1800 : 1450)
        if (cancelledRef.current) return
        const frame = await captureFrame(view.id)
        collected.push(frame)
        previewsRef.current = collected
        setFrames([...collected])
      }
      stopCamera()
      setPhase('ready')
      setMessage('9-view camera capture ready · reconstruction adapter is the next boundary')
      onScanReady?.({
        subjectId: subjectId?.trim() || null,
        frames: collected,
        source: 'monocular-rgb-multiframe',
      })
    } catch (cause) {
      stopCamera()
      setPhase('error')
      const text = cause instanceof Error ? cause.message : 'Unable to complete the camera scan.'
      setError(text)
      setMessage('Camera scan unavailable')
    }
  }

  const current = PERSONAL_AVATAR_CAPTURE_VIEWS[activeIndex] ?? PERSONAL_AVATAR_CAPTURE_VIEWS[0]
  const progress = frames.length / PERSONAL_AVATAR_CAPTURE_VIEWS.length

  return (
    <section
      data-personal-avatar-camera="v1"
      data-avatar-truth-layer="camera-surface-avatar"
      data-patient-specific-internal-anatomy="not-inferred"
      data-raw-frame-persistence="ephemeral"
      className={
        embedded
          ? 'space-y-4 text-slate-900 dark:text-white'
          : 'pmd-surface-card overflow-hidden rounded-[22px] text-slate-900 dark:text-white'
      }
      aria-labelledby="personal-avatar-camera-title"
    >
      {!embedded && (
        <header className="flex items-center justify-between gap-3 border-b border-black/10 px-4 py-3.5 dark:border-white/10 sm:px-5">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-400">
              My Body · Camera Scan
            </div>
            <h3 id="personal-avatar-camera-title" className="mt-0.5 truncate text-base font-bold tracking-tight sm:text-lg">
              3D Surface Avatar Capture
            </h3>
          </div>
          <div className="shrink-0 rounded-full border border-black/10 bg-slate-100 px-3 py-1 text-xs font-semibold tabular-nums text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-200">
            {frames.length}/9 views
          </div>
        </header>
      )}

      <div className={embedded ? 'grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(300px,.8fr)] lg:items-stretch' : 'grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1.18fr)_minmax(300px,.82fr)] lg:items-stretch'}>
        {/* Left: Guided Camera Viewfinder (Apple Face ID–style intro before capture) */}
        <div className="dark relative overflow-hidden rounded-2xl border border-black/10 bg-[#0b1016] text-white dark:border-white/12 lg:h-full lg:min-h-[368px]">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="h-[320px] w-full scale-x-[-1] object-cover sm:h-[368px] lg:absolute lg:inset-0 lg:h-full"
            aria-label="Personal avatar camera preview"
          />

          {phase !== 'capturing' && phase !== 'permission' ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-b from-slate-900/70 via-slate-950/80 to-slate-950/92 p-6 text-center">
              <div className="grid h-14 w-14 place-items-center rounded-2xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-300 shadow-sm">
                <IconVideo size={26} />
              </div>
              <h4 id={embedded ? 'personal-avatar-camera-title' : undefined} className="mt-3.5 text-base font-semibold tracking-tight text-white sm:text-lg">
                {phase === 'ready' ? '9-angle capture complete' : 'Ready for 9-angle capture'}
              </h4>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-300 sm:text-[13px]">
                Follow the on-screen pose guide across 9 quick angles. Temporary frames stay in memory only.
              </p>
              <button
                type="button"
                data-pmd-native="true"
                onClick={() => void runGuidedScan()}
                className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-emerald-700 px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.98]"
              >
                {phase === 'ready' ? 'Scan Again' : 'Start Camera Scan'}
              </button>
            </div>
          ) : null}

          <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
            <span className="rounded-full border border-white/15 bg-black/55 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
              {phase === 'capturing' ? `Step ${activeIndex + 1} of 9 · ${current.label}` : 'Memory-only camera'}
            </span>
            <span className="rounded-full border border-white/15 bg-black/55 px-2.5 py-1 text-[11px] font-medium tabular-nums text-slate-200 backdrop-blur-md">
              {frames.length}/9
            </span>
          </div>

          <div className="absolute inset-x-3 bottom-3 rounded-xl border border-white/12 bg-black/65 px-3.5 py-2.5 backdrop-blur-md">
            <div className="truncate text-xs font-medium text-white">{message}</div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15">
              <div className="h-full rounded-full bg-emerald-400 transition-[width] duration-300" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
        </div>

        {/* Right: Clear Numbered 3x3 Angle Checklist + Progressive Disclosure */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
              Angle Checklist
            </span>
            <span className="rounded-full border border-black/10 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-200">
              {frames.length} of 9 captured
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2" aria-label="3 by 3 personal avatar capture QA grid">
            {PERSONAL_AVATAR_CAPTURE_VIEWS.map((view, idx) => {
              const frame = frames.find((item) => item.viewId === view.id)
              const isCurrent = phase === 'capturing' && activeIndex === idx
              return (
                <div
                  key={view.id}
                  className={`relative flex aspect-[4/3.6] flex-col items-center justify-center overflow-hidden rounded-xl border p-1.5 text-center transition ${
                    frame
                      ? 'border-emerald-600/50 bg-emerald-50/70 dark:border-emerald-400/50 dark:bg-emerald-950/30'
                      : isCurrent
                        ? 'border-emerald-600 bg-emerald-50/80 ring-2 ring-emerald-500/25 dark:border-emerald-400 dark:bg-emerald-500/15'
                        : 'border-black/10 bg-slate-50 dark:border-white/12 dark:bg-white/[0.04]'
                  }`}
                >
                  {frame ? (
                    <>
                      <img src={frame.previewUrl} alt={view.label} className="absolute inset-0 h-full w-full object-cover" />
                      <div className="relative mt-auto flex w-full items-center justify-center gap-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[10.5px] font-semibold text-white backdrop-blur-xs">
                        <IconCheck size={11} className="text-emerald-300" />
                        <span className="truncate">{view.label}</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <span
                        className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold tabular-nums ${
                          isCurrent
                            ? 'bg-emerald-700 text-white'
                            : 'bg-slate-200/80 text-slate-700 dark:bg-white/10 dark:text-slate-200'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="mt-1.5 line-clamp-1 text-[11px] font-semibold leading-tight text-slate-700 dark:text-slate-200">
                        {view.label}
                      </span>
                    </>
                  )}
                </div>
              )
            })}
          </div>

          {error ? (
            <div role="alert" className="rounded-xl border border-rose-500/25 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-400/25 dark:bg-rose-950/35 dark:text-rose-200">
              {error}
            </div>
          ) : null}

          <button
            ref={noticeBtnRef}
            type="button"
            data-pmd-native="true"
            aria-expanded={showNotice}
            onClick={() => setShowNotice((v) => !v)}
            className="flex min-h-[42px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-black/10 bg-slate-50/80 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/12 dark:bg-white/[0.03] dark:text-slate-200 dark:hover:bg-white/[0.07]"
          >
            <span className="inline-flex items-center gap-1.5">
              <IconInfo size={14} className="text-slate-500 dark:text-slate-400" />
              Privacy &amp; Medical Notice
            </span>
            <span aria-hidden="true" className="text-[11px] font-semibold text-slate-400">ⓘ</span>
          </button>

          <FloatingIconPopover
            open={showNotice}
            onClose={() => setShowNotice(false)}
            anchorRef={noticeBtnRef}
            title="Privacy & Medical Notice"
            badge="Truth boundary"
            align="right"
            desktopWidth={360}
            role="note"
          >
            <div className="space-y-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              <p className="m-0">
                Camera capture is live; rigged mesh reconstruction requires a verified reconstruction adapter before it may be called complete.
              </p>
              <p className="m-0">{PERSONAL_AVATAR_TRUTH_BOUNDARY}</p>
            </div>
          </FloatingIconPopover>
        </div>

        <details
          className="group rounded-xl border border-black/10 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/12 dark:bg-white/[0.03] lg:col-span-2"
          onToggle={(e) => setShowCadTwin(e.currentTarget.open)}
        >
          <summary className="flex min-h-[28px] cursor-pointer list-none items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-100">
            <span>3D CAD/CAE Twin Preview</span>
            <span aria-hidden="true" className="text-slate-400">{showCadTwin ? '−' : '+'}</span>
          </summary>
          {showCadTwin ? (
            <div className="pt-2.5">
              <Suspense fallback={<div className="p-3 text-xs text-slate-500 dark:text-slate-300">Loading 3D CAD/CAE twin…</div>}>
                <Img2ThreeJsTwinViewport capturedFrameCount={frames.length} />
              </Suspense>
            </div>
          ) : null}
        </details>
      </div>
    </section>
  )
}
