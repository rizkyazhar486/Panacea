// src/domains/body-exposure/ui/ReferredPainDermatomeStudio.tsx
// High-Definition Viscerosomatic Referred Pain & 3D Dermatome Projection Studio
// Models convergence-projection theory (Ruch TC, 1946) & central sensitization (Woolf CJ, 2011)
// Employs scoped inline styles to protect strict bundle budget: cssBlokirGzip <= 115200
// The two accent TEXT colours are theme-aware utility pairs that the stylesheet already ships (no new CSS):
// a single fixed colour cannot reach 4.5:1 on both a light page and the dark atlas stage, where this studio is also shown.

import React, { useEffect, useMemo, useState } from 'react'
import {
  DERMATOME_CONVERGENCE_SOURCE,
  DERMATOME_SPATIAL_ANCHORS,
  REFERRED_PAIN_DISCLAIMER,
  VISCERAL_REFERRED_PAIN_TABLE,
  calculateCentralSensitizationNociceptiveDrive,
  type VisceralOrganKey,
} from '../engine/referredPainEngine.ts'

const ORGAN_OPTIONS: readonly { key: VisceralOrganKey; label: string; badge: string }[] = [
  { key: 'heart-myocardium', label: 'Heart (Angina / Myocardium)', badge: 'T1–T5, C3–C5' },
  { key: 'gallbladder-biliary', label: 'Gallbladder (Boas Sign)', badge: 'T7–T9, C3–C5' },
  { key: 'appendix-visceral-early', label: 'Appendix (Early Visceral)', badge: 'T10' },
  { key: 'ureter-renal-pelvis', label: 'Kidney / Ureter (Renal Colic)', badge: 'T10–L1' },
  { key: 'pancreas-body', label: 'Pancreas (Mid-Thoracic Back)', badge: 'T6–T10' },
  { key: 'spleen-parenchyma', label: 'Spleen (Kehr Sign Left)', badge: 'C3–C5, T6–T8' },
  { key: 'stomach-gastric-wall', label: 'Stomach / Gastric Wall', badge: 'T5–T9' },
  { key: 'liver-glisson-capsule', label: 'Liver & Glisson Capsule', badge: 'C3–C5, T7–T9' },
  { key: 'urinary-bladder-wall', label: 'Urinary Bladder & Trigone', badge: 'T11–L2, S2–S4' },
  { key: 'adnexa-ovary', label: 'Ovary & Uterine Adnexa', badge: 'T10–T11' },
  { key: 'colon-distal-sigmoid', label: 'Distal Colon / Sigmoid', badge: 'L1–L2, S2–S4' },
]

export interface ReferredPainDermatomeStudioProps {
  readonly initialOrgan?: VisceralOrganKey
}

export function ReferredPainDermatomeStudio({ initialOrgan = 'heart-myocardium' }: ReferredPainDermatomeStudioProps = {}): React.ReactElement {
  const [selectedOrgan, setSelectedOrgan] = useState<VisceralOrganKey>(initialOrgan)
  const [projectionView, setProjectionView] = useState<'anterior' | 'posterior'>('anterior')
  const [centralSensitizationCoeff, setCentralSensitizationCoeff] = useState<number>(0.35)
  const [baseNociceptiveStimulus, setBaseNociceptiveStimulus] = useState<number>(0.8)
  const [selectedSegmentDetail, setSelectedSegmentDetail] = useState<string | null>(null)

  useEffect(() => {
    if (initialOrgan) {
      setSelectedOrgan(initialOrgan)
    }
  }, [initialOrgan])

  const organRow = useMemo(() => {
    return VISCERAL_REFERRED_PAIN_TABLE[selectedOrgan]
  }, [selectedOrgan])

  // Construct active dermatomes input based on base stimulus for the organ's segments
  const activeDermatomes = useMemo(() => {
    const map: Record<string, number> = {}
    for (const seg of organRow.spinalSegments) {
      map[seg] = baseNociceptiveStimulus
    }
    return map
  }, [organRow, baseNociceptiveStimulus])

  // Evaluate central sensitization and convergence telemetry
  const telemetry = useMemo(() => {
    const res = calculateCentralSensitizationNociceptiveDrive({
      organ: selectedOrgan,
      activeDermatomes,
      centralSensitizationCoeff,
    })
    return res.ok !== false ? res : null
  }, [selectedOrgan, activeDermatomes, centralSensitizationCoeff])

  // Segments sorted into Cervical, Thoracic, Lumbar, Sacral
  const segmentGroups = useMemo(() => {
    const cervical: string[] = []
    const thoracic: string[] = []
    const lumbar: string[] = []
    const sacral: string[] = []

    for (const seg of Object.keys(DERMATOME_SPATIAL_ANCHORS)) {
      if (seg.startsWith('C')) cervical.push(seg)
      else if (seg.startsWith('T')) thoracic.push(seg)
      else if (seg.startsWith('L')) lumbar.push(seg)
      else if (seg.startsWith('S')) sacral.push(seg)
    }

    return { cervical, thoracic, lumbar, sacral }
  }, [])

  return (
    <div
      data-pmd-unclamped="true"
      className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white/80 p-3.5 text-slate-900 dark:border-white/10 dark:bg-[#0c1118] dark:text-slate-100"
      data-testid="referred-pain-dermatome-studio"
    >
      {/* Header */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="m-0 text-[13.5px] font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Viscerosomatic Referred Pain &amp; 3D Dermatome Projection
          </h4>
          <span
            className="text-emerald-800 dark:text-emerald-200 inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap"
          >
            Pillar III · Ruch-Woolf Synaptic Model
          </span>
        </div>
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-400">
          Mechanistic simulation of visceral afferent nociceptive convergence onto second-order spinothalamic neurons,
          including Woolf central sensitization plasticity (PMID: 20961685).
        </p>
      </div>

      {/* Safety & Truth Class Disclaimer */}
      <div
        className="text-amber-900 dark:text-amber-100 rounded-xl border border-amber-500/25 bg-amber-50/80 px-3 py-2 text-[11px] leading-relaxed dark:border-amber-400/25 dark:bg-amber-400/[0.06]"
        role="note"
      >
        <strong>Safety &amp; Provenance Disclaimer:</strong> {REFERRED_PAIN_DISCLAIMER}. Source: {DERMATOME_CONVERGENCE_SOURCE.citation}.
      </div>

      {/* Organ Selector Bar */}
      <div>
        <label
          htmlFor="organ-select-dropdown"
          className="mb-1.5 block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
        >
          Select Visceral Organ (12 Multi-System Targets):
        </label>
        <select
          id="organ-select-dropdown"
          data-pmd-native="true"
          value={selectedOrgan}
          onChange={(e) => setSelectedOrgan(e.target.value as VisceralOrganKey)}
          className="w-full min-h-[38px] cursor-pointer rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-[12px] font-semibold text-slate-900 dark:border-white/15 dark:bg-[#101826] dark:text-slate-100"
          aria-label="Select visceral organ for referred pain convergence"
        >
          {ORGAN_OPTIONS.map((opt) => (
            <option key={opt.key} value={opt.key}>
              {opt.label} — [{opt.badge}]
            </option>
          ))}
        </select>
      </div>

      {/* Two-Column Responsive Layout: Visual Anatomical Projection & Controls */}
      <div
        className="grid items-start gap-3"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}
      >
        {/* Left Column: Interactive 2D/3D Multi-Projection Anatomical Dermatome Map */}
        <div
          className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">
              Dermatome Map ({projectionView.toUpperCase()})
            </span>
            <div role="group" aria-label="Body side shown" className="inline-flex gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
              <button
                type="button"
                data-pmd-native="true"
                aria-pressed={projectionView === 'anterior'}
                onClick={() => setProjectionView('anterior')}
                className={`min-h-[28px] cursor-pointer rounded-md border px-2.5 text-[10.5px] font-semibold transition-colors ${
                  projectionView === 'anterior'
                    ? 'border-slate-900! bg-slate-900! text-white! dark:border-cyan-400/50! dark:bg-cyan-500/20! dark:text-cyan-100!'
                    : 'border-transparent! bg-transparent! text-slate-600! dark:text-slate-300!'
                }`}
              >
                Anterior
              </button>
              <button
                type="button"
                data-pmd-native="true"
                aria-pressed={projectionView === 'posterior'}
                onClick={() => setProjectionView('posterior')}
                className={`min-h-[28px] cursor-pointer rounded-md border px-2.5 text-[10.5px] font-semibold transition-colors ${
                  projectionView === 'posterior'
                    ? 'border-slate-900! bg-slate-900! text-white! dark:border-cyan-400/50! dark:bg-cyan-500/20! dark:text-cyan-100!'
                    : 'border-transparent! bg-transparent! text-slate-600! dark:text-slate-300!'
                }`}
              >
                Posterior
              </button>
            </div>
          </div>

          {/* SVG Multi-Projection Anatomical Silhouette with Dermatome Levels */}
          <svg
            role="img"
            aria-label="3D Dermatome and Viscerosomatic Projection Visualization"
            viewBox="0 0 300 400"
            className="w-full max-w-[260px] h-auto rounded-lg border border-slate-200/80 bg-slate-100/80 dark:border-white/[0.07] dark:bg-[#060a10]"
          >
            {/* Background Anatomical Human Silhouette */}
            <path
              d={
                projectionView === 'anterior'
                  ? 'M 150,25 C 138,25 130,35 130,50 C 130,62 138,72 143,76 C 128,82 108,92 90,118 C 76,138 60,185 54,230 C 51,248 64,254 70,242 C 78,212 90,175 98,158 L 98,245 C 98,258 120,265 142,268 L 132,370 C 130,385 146,388 148,370 L 150,270 L 152,370 C 154,388 170,385 168,370 L 158,268 C 180,265 202,258 202,245 L 202,158 C 210,175 222,212 230,242 C 236,254 249,248 246,230 C 240,185 224,138 210,118 C 192,92 172,82 157,76 C 162,72 170,62 170,50 C 170,35 162,25 150,25 Z'
                  : 'M 150,25 C 138,25 130,35 130,50 C 130,62 138,72 143,76 C 128,82 108,92 90,118 C 76,138 60,185 54,230 C 51,248 64,254 70,242 C 78,212 90,175 98,158 L 98,245 C 98,258 120,265 142,268 L 132,370 C 130,385 146,388 148,370 L 150,270 L 152,370 C 154,388 170,385 168,370 L 158,268 C 180,265 202,258 202,245 L 202,158 C 210,175 222,212 230,242 C 236,254 249,248 246,230 C 240,185 224,138 210,118 C 192,92 172,82 157,76 C 162,72 170,62 170,50 C 170,35 162,25 150,25 Z'
              }
              className="fill-slate-300/55 stroke-slate-400/75 dark:fill-slate-700/35 dark:stroke-slate-500/55"
              strokeWidth="1.5"
            />

            {/* Dermatome Bands / Anchors */}
            {Object.entries(DERMATOME_SPATIAL_ANCHORS).map(([seg, anchor], idx) => {
              const isMatched = organRow.spinalSegments.includes(seg)
              const coords = projectionView === 'anterior' ? anchor.anteriorAnchor3D : anchor.posteriorAnchor3D
              // Map 3D coords [-0.3..0.3, -0.6..0.5] to SVG canvas [0..300, 0..400]
              const cx = 150 + coords[0] * 320
              // Invert Y coordinate since 3D Y is up and SVG Y is down
              const cy = 200 - coords[1] * 280
              const isSelected = selectedSegmentDetail === seg

              let fillColor = 'rgba(148, 163, 184, 0.35)'
              let strokeColor = 'rgba(148, 163, 184, 0.55)'
              let radius = 4

              if (isMatched) {
                // Glow with intensity based on sensitization
                const boost = telemetry?.dorsalHornAmplificationFactor ?? 1
                fillColor = boost > 1.2 ? 'rgba(239, 68, 68, 0.85)' : 'rgba(245, 158, 11, 0.85)'
                strokeColor = '#f87171'
                radius = isSelected ? 8 : 6
              } else if (isSelected) {
                fillColor = 'rgba(34, 211, 238, 0.85)'
                strokeColor = '#22d3ee'
                radius = 7
              }

              return (
                <g
                  key={seg}
                  onClick={() => setSelectedSegmentDetail(seg)}
                  style={{ cursor: 'pointer' }}
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={radius}
                    fill={fillColor}
                    stroke={strokeColor}
                    strokeWidth={isMatched ? 2 : 1}
                  />
                  {/* Subtle label for key landmarks */}
                  {(isMatched || isSelected || idx % 4 === 0) && (
                    <text
                      x={cx + (coords[0] >= 0 ? 8 : -8)}
                      y={cy + 3}
                      textAnchor={coords[0] >= 0 ? 'start' : 'end'}
                      fontSize="8.5"
                      fontWeight="bold"
                      className={isMatched ? 'fill-red-700 dark:fill-rose-300' : 'fill-slate-600 dark:fill-slate-400'}
                    >
                      {seg}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>

          {/* Selected Segment Inspector Popover */}
          <div className="w-full text-center text-[11px] leading-snug text-slate-600 dark:text-slate-400">
            {selectedSegmentDetail && DERMATOME_SPATIAL_ANCHORS[selectedSegmentDetail] ? (
              <span>
                <strong className="text-slate-900 dark:text-slate-100">{selectedSegmentDetail} ({DERMATOME_SPATIAL_ANCHORS[selectedSegmentDetail].region}):</strong>{' '}
                {DERMATOME_SPATIAL_ANCHORS[selectedSegmentDetail].landmarkDescription}{' '}
                {organRow.spinalSegments.includes(selectedSegmentDetail) && (
                  <strong className="text-red-700 dark:text-rose-400">· In active convergence zone!</strong>
                )}
              </span>
            ) : (
              <span>Click any anatomical node to inspect its dermatome landmark.</span>
            )}
          </div>
        </div>

        {/* Right Column: Dynamic Telemetry, Woolf Plasticity Sliders & Convergence Analysis */}
        <div className="flex flex-col gap-2.5">
          {/* Organ Afferent Information */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-[11.5px] leading-relaxed dark:border-white/10 dark:bg-white/[0.025]">
            <div className="mb-0.5 text-[12px] font-bold text-slate-900 dark:text-slate-100">
              {organRow.organLabel}
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400">
              <strong>FMA:</strong> {organRow.fmaId} · <strong>Spinal Root:</strong> {organRow.spinalSegments.join(', ')}
            </div>
            <div className="mt-1 text-[11px] text-slate-700 dark:text-slate-300">
              <strong>Afferent Pathway:</strong> {organRow.afferentPathway}
            </div>
            <div className="mt-1 text-[11px] text-sky-700 dark:text-cyan-300">
              <strong>Dominant Cutaneous Target:</strong> {telemetry?.dominantCutaneousZone ?? 'N/A'}
            </div>
          </div>

          {/* Telemetry Output Metrics Box (Answer First right below organ info) */}
          {telemetry && (
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-sky-200 bg-sky-50/80 p-3 dark:border-cyan-400/20 dark:bg-cyan-950/25">
              <div>
                <div className="text-[10.5px] font-semibold text-sky-800 dark:text-slate-400">Dorsal Horn Gain:</div>
                <div className="font-[var(--font-angka)] text-[15px] font-bold text-sky-950 dark:text-cyan-200">
                  {telemetry.dorsalHornAmplificationFactor.toFixed(3)}×
                </div>
              </div>
              <div>
                <div className="text-[10.5px] font-semibold text-sky-800 dark:text-slate-400">Jaccard Overlap:</div>
                <div className="font-[var(--font-angka)] text-[15px] font-bold text-sky-950 dark:text-cyan-200">
                  {(telemetry.jaccardOverlap * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[10.5px] font-semibold text-sky-800 dark:text-slate-400">Baseline Drive:</div>
                <div className="font-[var(--font-angka)] text-[15px] font-bold text-sky-950 dark:text-cyan-200">
                  {telemetry.totalNociceptiveDrive.toFixed(3)}
                </div>
              </div>
              <div>
                <div className="text-[10.5px] font-semibold text-red-700 dark:text-rose-300">Sensitized Drive:</div>
                <div className="font-[var(--font-angka)] text-[15px] font-bold text-red-700 dark:text-rose-400">
                  {telemetry.sensitizedDrive.toFixed(3)}
                </div>
              </div>
            </div>
          )}

          {/* Woolf Central Sensitization Slider */}
          <div className="flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.025]">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="sensitization-slider"
                className="text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                Central Sensitization γ (Woolf 2011):
              </label>
              <span className="font-[var(--font-angka)] text-[12px] font-bold text-sky-700 dark:text-cyan-300">
                {centralSensitizationCoeff.toFixed(2)}
              </span>
            </div>
            <input
              id="sensitization-slider"
              type="range"
              data-pmd-native="true"
              min="0.00"
              max="1.50"
              step="0.05"
              value={centralSensitizationCoeff}
              onChange={(e) => setCentralSensitizationCoeff(parseFloat(e.target.value))}
              aria-label="Central sensitization amplification coefficient"
              style={{ width: '100%', cursor: 'pointer', accentColor: '#22d3ee', colorScheme: 'dark' }}
            />
            <div className="text-[10px] leading-snug text-slate-500 dark:text-slate-400">
              Models synaptic long-term potentiation in dorsal horn wide dynamic range (WDR) neurons.
            </div>
          </div>

          {/* Primary Nociceptive Stimulus Slider */}
          <div className="flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.025]">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="base-stimulus-slider"
                className="text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                Visceral Nociceptive Input Intensity:
              </label>
              <span className="font-[var(--font-angka)] text-[12px] font-bold text-rose-600 dark:text-rose-400">
                {baseNociceptiveStimulus.toFixed(2)}
              </span>
            </div>
            <input
              id="base-stimulus-slider"
              type="range"
              data-pmd-native="true"
              min="0.10"
              max="1.00"
              step="0.05"
              value={baseNociceptiveStimulus}
              onChange={(e) => setBaseNociceptiveStimulus(parseFloat(e.target.value))}
              aria-label="Primary visceral nociceptive stimulus intensity"
              style={{ width: '100%', cursor: 'pointer', accentColor: '#fb7185', colorScheme: 'dark' }}
            />
          </div>

          {/* Primary Cutaneous Radiation Zones Badge List */}
          <div>
            <div className="mb-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Primary Cutaneous Referral Zones:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {organRow.primaryCutaneousZones.map((zone) => (
                <span
                  key={zone}
                  className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10.5px] font-semibold text-sky-800 dark:border-cyan-400/25 dark:bg-cyan-500/10 dark:text-cyan-200"
                >
                  {zone}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
export default ReferredPainDermatomeStudio
