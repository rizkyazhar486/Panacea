import { useEffect, useRef } from 'react'
import {
  MIN_LANDMARK_VISIBILITY,
  POSE_SKELETON_EDGES,
  type PoseFrame,
} from '../../../domains/personal-health/engine/poseVideoKinematics.ts'

/** Landmarks drawn over the video: limbs and trunk only (face points are not used for kinematics). */
const DRAWN_POINTS = [11, 12, 13, 14, 15, 16, 19, 20, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]

/**
 * Draws the model's landmarks for the frame on screen. Draws nothing when the frame has no detection:
 * no synthetic skeleton is drawn over the user video.
 */
export function PoseOverlay({
  frame,
  videoWidthPx,
  videoHeightPx,
}: {
  frame: PoseFrame | null
  videoWidthPx: number
  videoHeightPx: number
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const draw = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const cw = Math.max(1, Math.round(rect.width * dpr))
      const ch = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch }
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, cw, ch)
      const pts = frame?.image
      if (!pts || videoWidthPx <= 0 || videoHeightPx <= 0) return
      // Same letterboxing as the <video> element's object-contain.
      const scale = Math.min(cw / videoWidthPx, ch / videoHeightPx)
      const ox = (cw - videoWidthPx * scale) / 2
      const oy = (ch - videoHeightPx * scale) / 2
      const px = (i: number) => ox + pts[i]!.x * videoWidthPx * scale
      const py = (i: number) => oy + pts[i]!.y * videoHeightPx * scale
      const vis = (i: number) => (typeof pts[i]?.visibility === 'number' ? pts[i]!.visibility! : 1)
      ctx.lineWidth = 3 * dpr
      ctx.lineCap = 'round'
      for (const [a, b] of POSE_SKELETON_EDGES) {
        if (vis(a) < MIN_LANDMARK_VISIBILITY || vis(b) < MIN_LANDMARK_VISIBILITY) continue
        const left = a % 2 === 1 && b % 2 === 1
        const right = a % 2 === 0 && b % 2 === 0
        ctx.strokeStyle = left ? 'rgba(52,211,153,0.95)' : right ? 'rgba(251,191,36,0.95)' : 'rgba(255,255,255,0.85)'
        ctx.beginPath()
        ctx.moveTo(px(a), py(a))
        ctx.lineTo(px(b), py(b))
        ctx.stroke()
      }
      for (const i of DRAWN_POINTS) {
        const visible = vis(i) >= MIN_LANDMARK_VISIBILITY
        ctx.beginPath()
        ctx.arc(px(i), py(i), (visible ? 4 : 3) * dpr, 0, Math.PI * 2)
        if (visible) { ctx.fillStyle = '#ffffff'; ctx.fill() } else { ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1 * dpr; ctx.stroke() }
      }
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [frame, videoWidthPx, videoHeightPx])

  return (
    <canvas
      ref={canvasRef}
      data-pose-overlay="model-landmarks"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
    />
  )
}
