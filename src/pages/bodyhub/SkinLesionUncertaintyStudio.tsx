import { useEffect, useMemo, useRef, useState } from 'react'

const CLASSES = [
  ['nv', 'Melanocytic nevus'],
  ['mel', 'Melanoma'],
  ['bkl', 'Benign keratosis-like lesion'],
  ['bcc', 'Basal cell carcinoma'],
  ['akiec', 'Actinic keratosis / intraepithelial carcinoma'],
  ['vasc', 'Vascular lesion'],
  ['df', 'Dermatofibroma'],
] as const

type Preset = 'peaked' | 'ambiguous' | 'flat'

const DISTRIBUTIONS: Record<Preset, number[]> = {
  peaked: [0.72, 0.08, 0.07, 0.05, 0.03, 0.03, 0.02],
  ambiguous: [0.31, 0.28, 0.16, 0.10, 0.07, 0.05, 0.03],
  flat: [0.16, 0.15, 0.15, 0.14, 0.14, 0.13, 0.13],
}

interface SkinOpticalMetrics {
  meanBrightness: number
  sharpnessScore: number
  centerContrastRgb: number
  colorSpread: number
  lrSymmetryPct: number
  qualityNote: string
}

function normalizedEntropy(probabilities: number[]) {
  const h = -probabilities.reduce((sum, p) => sum + (p > 0 ? p * Math.log(p) : 0), 0)
  return h / Math.log(probabilities.length)
}

function measureCanvasOptics(canvas: HTMLCanvasElement): SkinOpticalMetrics | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  const w = canvas.width
  const h = canvas.height
  if (w < 16 || h < 16) return null
  const { data } = ctx.getImageData(0, 0, w, h)
  const luma = new Float32Array(w * h)
  let sumL = 0
  let cR = 0, cG = 0, cB = 0, cN = 0
  let sR = 0, sG = 0, sB = 0, sN = 0

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!
      const l = 0.299 * r + 0.587 * g + 0.114 * b
      luma[y * w + x] = l
      sumL += l
      const dx = (x - w / 2) / (w / 2)
      const dy = (y - h / 2) / (h / 2)
      const dist = Math.hypot(dx, dy)
      if (dist < 0.35) { cR += r; cG += g; cB += b; cN++ }
      else if (dist > 0.55 && dist < 0.85) { sR += r; sG += g; sB += b; sN++ }
    }
  }
  const meanBrightness = Math.round(sumL / (w * h))

  let lapSum = 0, lapN = 0
  for (let y = 1; y < h - 1; y += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      const idx = y * w + x
      const lap = Math.abs(4 * luma[idx]! - luma[idx - 1]! - luma[idx + 1]! - luma[idx - w]! - luma[idx + w]!)
      lapSum += lap
      lapN++
    }
  }
  const sharpnessScore = Math.min(100, Math.round((lapSum / Math.max(1, lapN)) * 2.4))

  const cr = cR / Math.max(1, cN), cg = cG / Math.max(1, cN), cb = cB / Math.max(1, cN)
  const sr = sR / Math.max(1, sN), sg = sG / Math.max(1, sN), sb = sB / Math.max(1, sN)
  const centerContrastRgb = Math.round(Math.hypot(cr - sr, cg - sg, cb - sb))

  let varSum = 0
  for (let y = Math.floor(h * 0.3); y < Math.floor(h * 0.7); y++) {
    for (let x = Math.floor(w * 0.3); x < Math.floor(w * 0.7); x++) {
      const i = (y * w + x) * 4
      varSum += Math.hypot(data[i]! - cr, data[i + 1]! - cg, data[i + 2]! - cb)
    }
  }
  const colorSpread = Math.round(varSum / Math.max(1, Math.floor(w * 0.4) * Math.floor(h * 0.4)))

  let symDiff = 0, symN = 0
  const x0 = Math.floor(w * 0.25), x1 = Math.floor(w * 0.75)
  for (let y = Math.floor(h * 0.25); y < Math.floor(h * 0.75); y++) {
    for (let x = x0; x < Math.floor(w / 2); x++) {
      const mirror = x1 - (x - x0)
      symDiff += Math.abs(luma[y * w + x]! - luma[y * w + mirror]!)
      symN++
    }
  }
  const lrSymmetryPct = Math.max(0, Math.min(100, Math.round(100 - (symDiff / Math.max(1, symN)) * 0.8)))

  const qualityNote =
    meanBrightness < 55 ? 'Low lighting — move to brighter indirect light and retake.'
    : meanBrightness > 225 ? 'Overexposed glare — angle camera slightly off direct reflection.'
    : sharpnessScore < 14 ? 'Soft focus — hold camera 12–18 cm away and tap to focus.'
    : 'Good exposure and sharpness for local visual documentation.'

  return { meanBrightness, sharpnessScore, centerContrastRgb, colorSpread, lrSymmetryPct, qualityNote }
}

export function SkinLesionUncertaintyStudio() {
  const objectUrlRef = useRef<string | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [imageName, setImageName] = useState('')
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [optics, setOptics] = useState<SkinOpticalMetrics | null>(null)
  const [preset, setPreset] = useState<Preset>('ambiguous')
  const probabilities = DISTRIBUTIONS[preset]
  const entropy = useMemo(() => normalizedEntropy(probabilities), [probabilities])

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop()
      streamRef.current = null
    }
    setCameraActive(false)
  }

  useEffect(() => {
    return () => {
      stopCamera()
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
    }
  }, [])

  function analyzeUrlOnDevice(url: string) {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = 160; c.height = 160
      const ctx = c.getContext('2d', { willReadFrequently: true })
      if (!ctx) return
      ctx.drawImage(img, 0, 0, 160, 160)
      setOptics(measureCanvasOptics(c))
    }
    img.src = url
  }

  function loadImage(file: File | undefined) {
    if (!file) return
    stopCamera()
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
    const url = URL.createObjectURL(file)
    objectUrlRef.current = url
    setImageUrl(url)
    setImageName(file.name)
    analyzeUrlOnDevice(url)
  }

  async function startCamera() {
    setCameraError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live browser camera API unavailable here — use Photo / Upload below.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      })
      streamRef.current = stream
      setCameraActive(true)
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          void videoRef.current.play().catch(() => {})
        }
      })
    } catch {
      setCameraError('Camera permission denied or unavailable — use Photo / Upload below.')
    }
  }

  function captureFromCamera() {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) return
    const c = document.createElement('canvas')
    const side = Math.min(video.videoWidth, video.videoHeight)
    c.width = 512; c.height = 512
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    const sx = (video.videoWidth - side) / 2
    const sy = (video.videoHeight - side) / 2
    ctx.drawImage(video, sx, sy, side, side, 0, 0, 512, 512)
    const small = document.createElement('canvas')
    small.width = 160; small.height = 160
    const sctx = small.getContext('2d', { willReadFrequently: true })
    if (sctx) {
      sctx.drawImage(c, 0, 0, 160, 160)
      setOptics(measureCanvasOptics(small))
    }
    const dataUrl = c.toDataURL('image/jpeg', 0.9)
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
    setImageUrl(dataUrl)
    setImageName(`skin-camera-${new Date().toISOString().slice(11, 19)}.jpg`)
    stopCamera()
  }

  return (
    <section data-skin-uncertainty-studio="v1" className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-950">
      <div className="border-b border-neutral-200 bg-gradient-to-br from-amber-500/[0.08] via-transparent to-rose-500/[0.08] p-3 dark:border-white/10">
        <div className="text-[9px] font-black uppercase tracking-[0.18em] text-amber-600 dark:text-amber-300">Skin camera × on-device optics × uncertainty</div>
        <h3 className="mt-1 text-sm font-black text-ink dark:text-white">Live skin camera capture &amp; classifier uncertainty</h3>
        <p className="mt-1 text-[10.5px] leading-relaxed text-neutral-500">
          Capture a skin region locally with your camera (ephemeral, never uploaded) for basic lighting & focus framing checks, then switch between synthetic probability shapes. The image is never analysed for diagnosis: the probabilities are teaching examples only.
        </p>
      </div>

      <div className="grid gap-3 p-3 md:grid-cols-[0.95fr_1.05fr]">
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 dark:border-white/10 dark:bg-white/[0.03]">
          {cameraActive ? (
            <div className="relative aspect-square w-full bg-black">
              <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
              <div aria-hidden className="pointer-events-none absolute inset-0 m-auto h-36 w-36 rounded-full border-2 border-dashed border-amber-400/80" />
            </div>
          ) : imageUrl ? (
            <img src={imageUrl} alt={imageName ? `Locally captured skin image: ${imageName}` : 'Locally captured skin image'} className="aspect-square w-full object-contain" />
          ) : (
            <div className="flex aspect-square items-center justify-center p-5 text-center text-[10.5px] leading-relaxed text-neutral-500">
              Tap Open Live Camera or Photo / Upload to inspect lighting, focus, and surface contrast locally on your device.
            </div>
          )}

          <div className="grid grid-cols-2 border-t border-neutral-200 dark:border-white/10">
            {cameraActive ? (
              <>
                <button
                  type="button"
                  onClick={captureFromCamera}
                  className="min-h-11 bg-amber-500 px-3 text-[10.5px] font-black text-black hover:bg-amber-400"
                >
                  Capture Photo
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="min-h-11 border-l border-neutral-200 px-3 text-[10.5px] font-black text-neutral-600 dark:border-white/10 dark:text-neutral-300"
                >
                  Stop Camera
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="min-h-11 px-3 text-[10.5px] font-black text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
                >
                  Open Live Camera
                </button>
                <label className="flex min-h-11 cursor-pointer items-center justify-center border-l border-neutral-200 px-3 text-[10.5px] font-black text-amber-700 hover:bg-amber-500/10 dark:border-white/10 dark:text-amber-300">
                  Photo / Upload
                  <input className="sr-only" type="file" accept="image/*" capture="environment" onChange={(event) => loadImage(event.target.files?.[0])} />
                </label>
              </>
            )}
          </div>

          {cameraError && (
            <p role="alert" className="border-t border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[10px] font-semibold text-amber-700 dark:text-amber-200">
              {cameraError}
            </p>
          )}

          {optics && (
            <div data-skin-optics-result="v1" className="border-t border-neutral-200 p-2.5 text-[10px] dark:border-white/10">
              <div className="font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-300">On-Device Image Optics (Measured Pixels)</div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 font-mono text-neutral-700 dark:text-neutral-200">
                <div>Brightness: <b>{optics.meanBrightness}/255</b></div>
                <div>Focus: <b>{optics.sharpnessScore}/100</b></div>
                <div>Center ΔRGB: <b>{optics.centerContrastRgb}</b></div>
                <div>L/R Symmetry: <b>{optics.lrSymmetryPct}%</b></div>
              </div>
              <p className="mt-1.5 text-neutral-500">{optics.qualityNote}</p>
            </div>
          )}
        </div>

        <div>
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Synthetic uncertainty shape">
            {(['peaked', 'ambiguous', 'flat'] as Preset[]).map((key) => (
              <button key={key} type="button" aria-pressed={preset === key} onClick={() => setPreset(key)} className={`min-h-11 rounded-xl border px-2 text-[10px] font-black capitalize ${preset === key ? 'border-amber-400 bg-amber-400 text-black' : 'border-neutral-200 text-neutral-600 dark:border-white/10 dark:text-neutral-300'}`}>
                {key}
              </button>
            ))}
          </div>

          <div className="mt-3 space-y-2">
            {CLASSES.map(([id, label], index) => (
              <div key={id}>
                <div className="flex items-center justify-between gap-2 text-[9.5px]">
                  <span className="truncate font-bold text-neutral-600 dark:text-neutral-300">{label}</span>
                  <span className="font-mono text-neutral-500">{Math.round(probabilities[index] * 100)}%</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/5">
                  <div className="h-full rounded-full bg-amber-400" style={{ width: `${probabilities[index] * 100}%` }} />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 rounded-xl border border-sky-400/20 bg-sky-400/[0.05] p-2.5">
            <div className="text-[9px] font-black uppercase tracking-wide text-sky-600 dark:text-sky-300">Normalized uncertainty</div>
            <div className="mt-1 text-2xl font-black tabular-nums text-ink dark:text-white">{entropy.toFixed(2)}</div>
            <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">0 means one class dominates; values nearer 1 mean the distribution is more diffuse. This is Shannon entropy of a synthetic teaching distribution, not diagnostic confidence about the captured photo.</p>
          </div>
        </div>
      </div>

      <div className="border-t border-neutral-200 p-3 text-[9.5px] leading-relaxed text-neutral-500 dark:border-white/10">
        <b className="text-amber-600 dark:text-amber-300">Boundary.</b> H_norm = −Σ pᵢ ln(pᵢ) / ln(K). Class names mirror the HAM10000 task vocabulary for teaching context. SpyrosAlvanakis/DNN_Ham10000 is used only as a capability reference because repository-level reuse terms have not been verified; no code, weights, images, metrics, or claims are copied. Camera frames stay ephemeral in browser memory. Panacea does not classify the loaded image, estimate malignancy, or replace dermoscopy, histopathology, or clinician assessment.
      </div>
    </section>
  )
}

export default SkinLesionUncertaintyStudio
