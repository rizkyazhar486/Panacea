import { useMemo } from 'react'
import {
  JOINT_SPECS,
  jointSeries,
  type JointId,
  type PoseTrack,
} from '../../../domains/personal-health/engine/poseVideoKinematics.ts'

const SERIES: { id: JointId; color: string }[] = [
  { id: 'leftKnee', color: '#34d399' },
  { id: 'rightKnee', color: '#fbbf24' },
  { id: 'leftHip', color: '#60a5fa' },
  { id: 'rightHip', color: '#f472b6' },
  { id: 'leftElbow', color: '#a78bfa' },
  { id: 'rightElbow', color: '#fb923c' },
]

const W = 600
const H = 150
const PAD = { l: 34, r: 8, t: 8, b: 18 }

/**
 * Joint angle over time from the extracted track (image-plane angles). Gaps where the model did not see the
 * joint stay as gaps; nothing is interpolated across them. Click or tap to seek the video.
 */
export function JointAngleChart({
  track,
  timeSec,
  onSeek,
}: {
  track: PoseTrack
  timeSec: number
  onSeek: (tSec: number) => void
}) {
  const lines = useMemo(() => {
    const maxGap = 2 / track.sampleFps + 1e-6
    return SERIES.map((s) => {
      const pts = jointSeries(track, s.id, 'model_image_2d')
      const segments: { t: number; deg: number }[][] = []
      for (const p of pts) {
        const last = segments[segments.length - 1]
        const prev = last?.[last.length - 1]
        if (!last || !prev || p.t - prev.t > maxGap) segments.push([p])
        else last.push(p)
      }
      return { ...s, segments, n: pts.length }
    })
  }, [track])

  const dur = Math.max(track.durationSec, 1e-3)
  const x = (t: number) => PAD.l + (t / dur) * (W - PAD.l - PAD.r)
  const y = (deg: number) => PAD.t + (1 - Math.max(0, Math.min(180, deg)) / 180) * (H - PAD.t - PAD.b)
  const label = (id: JointId) => JOINT_SPECS.find((j) => j.id === id)?.label ?? id

  return (
    <figure className="rounded-xl border border-white/10 bg-black/30 p-2" data-joint-angle-chart="model_image_2d">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full cursor-pointer touch-none"
        role="img"
        aria-label="Joint angles over time from the extracted landmarks. Click to seek the video."
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          const sx = ((e.clientX - r.left) / r.width) * W
          onSeek(Math.max(0, Math.min(dur, ((sx - PAD.l) / (W - PAD.l - PAD.r)) * dur)))
        }}
      >
        {[0, 45, 90, 135, 180].map((d) => (
          <g key={d}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(d)} y2={y(d)} stroke="rgba(255,255,255,0.08)" />
            <text x={PAD.l - 4} y={y(d) + 3} fontSize="9" textAnchor="end" fill="rgba(255,255,255,0.45)">{d}°</text>
          </g>
        ))}
        {lines.map((l) => l.segments.map((seg, i) => (
          <polyline
            key={`${l.id}-${i}`}
            fill="none"
            stroke={l.color}
            strokeWidth={1.6}
            points={seg.map((p) => `${x(p.t).toFixed(1)},${y(p.deg).toFixed(1)}`).join(' ')}
          />
        )))}
        <line x1={x(timeSec)} x2={x(timeSec)} y1={PAD.t} y2={H - PAD.b} stroke="#ffffff" strokeWidth={1} />
        <text x={W - PAD.r} y={H - 4} fontSize="9" textAnchor="end" fill="rgba(255,255,255,0.45)">{dur.toFixed(1)} s</text>
        <text x={PAD.l} y={H - 4} fontSize="9" fill="rgba(255,255,255,0.45)">0 s</text>
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[9px] text-white/55">
        {lines.map((l) => (
          <span key={l.id}><span aria-hidden="true" style={{ color: l.color }}>■</span> {label(l.id)} · {l.n} samples</span>
        ))}
      </figcaption>
    </figure>
  )
}
