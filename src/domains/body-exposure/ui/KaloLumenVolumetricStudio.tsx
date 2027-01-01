// src/domains/body-exposure/ui/KaloLumenVolumetricStudio.tsx
// KaloLumen 3-Layer DICOM Volumetric Raymarching & Multi-Planar Reconstruction (MPR) Studio
// Dual-projection responsive UI built with scoped inline styles to protect bundle budget

import React, { useEffect, useMemo, useState } from 'react'
import {
  DIAGNOSTIC_CT_PRESETS,
  computeDirectionalLightVector,
  computeMprSliceCoordinates,
  computeSubsurfacePenetrationDepth,
  computeTissueDiffuseTransmittance,
  createDefaultKaloLumenState,
  evaluateHounsfieldTransferFunction,
  intersectRayAabb,
  type DiagnosticCtWindowPreset,
  type DiagnosticCtWindowPresetId,
  type MultiPlanarViewMode,
} from '../engine/kaloLumenDicomEngine.ts'

export interface KaloLumenVolumetricStudioProps {
  readonly initialPresetId?: DiagnosticCtWindowPresetId
}

export function KaloLumenVolumetricStudio({ initialPresetId = 'MEDIASTINUM_SOFT_TISSUE' }: KaloLumenVolumetricStudioProps = {}): React.ReactElement {
  const [selectedPresetId, setSelectedPresetId] = useState<DiagnosticCtWindowPresetId>(initialPresetId)

  useEffect(() => {
    if (initialPresetId) {
      setSelectedPresetId(initialPresetId)
    }
  }, [initialPresetId])
  const [viewMode, setViewMode] = useState<MultiPlanarViewMode>('VOLUMETRIC_3D')
  const [azimuth, setAzimuth] = useState<number>(45)
  const [elevation, setElevation] = useState<number>(30)
  const [lightIntensity, setLightIntensity] = useState<number>(1200)
  const [sliceOffset, setSliceOffset] = useState<number>(0.5)
  const [tissueThicknessMm, setTissueThicknessMm] = useState<number>(2.5)

  // 3-Layer visibility & opacity toggles
  const [layer1Visible, setLayer1Visible] = useState<boolean>(true)
  const [layer1Opacity, setLayer1Opacity] = useState<number>(0.35)
  const [layer2Visible, setLayer2Visible] = useState<boolean>(true)
  const [layer2Opacity, setLayer2Opacity] = useState<number>(0.75)
  const [layer3Visible, setLayer3Visible] = useState<boolean>(true)
  const [layer3Opacity, setLayer3Opacity] = useState<number>(1.0)

  const activePreset: DiagnosticCtWindowPreset = useMemo(() => {
    return DIAGNOSTIC_CT_PRESETS.find((p) => p.id === selectedPresetId) ?? DIAGNOSTIC_CT_PRESETS[1]
  }, [selectedPresetId])

  const lightVector = useMemo(() => {
    return computeDirectionalLightVector(azimuth, elevation)
  }, [azimuth, elevation])

  const skinPen = useMemo(() => computeSubsurfacePenetrationDepth(0.05, 1.2), [])
  const visceraPen = useMemo(() => computeSubsurfacePenetrationDepth(0.15, 0.8), [])
  const bonePen = useMemo(() => computeSubsurfacePenetrationDepth(0.4, 2.5), [])

  const skinTransmittance = useMemo(() => computeTissueDiffuseTransmittance(tissueThicknessMm, skinPen), [tissueThicknessMm, skinPen])
  const visceraTransmittance = useMemo(() => computeTissueDiffuseTransmittance(tissueThicknessMm, visceraPen), [tissueThicknessMm, visceraPen])

  const mprCoords = useMemo(() => {
    return computeMprSliceCoordinates(viewMode, sliceOffset)
  }, [viewMode, sliceOffset])

  const rayHit = useMemo(() => {
    return intersectRayAabb([0, 0, -2], lightVector)
  }, [lightVector])

  const transferSample = useMemo(() => {
    return evaluateHounsfieldTransferFunction(activePreset.windowCenterHU, activePreset.windowCenterHU, activePreset.windowWidthHU)
  }, [activePreset])

  const engineState = useMemo(() => {
    return createDefaultKaloLumenState('2026-11-03T12:00:00.000Z')
  }, [])

  return (
    <div
      data-pmd-unclamped="true"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        padding: '14px',
        borderRadius: '14px',
        backgroundColor: '#0c1118',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        color: '#f8fafc',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        colorScheme: 'dark',
      }}
    >
      {/* Header Bar */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
          <span
            style={{
              fontSize: '10px',
              fontWeight: 700,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              color: '#67e8f9',
              backgroundColor: 'rgba(6, 182, 212, 0.14)',
              padding: '2px 7px',
              borderRadius: '6px',
              border: '1px solid rgba(6, 182, 212, 0.28)',
              whiteSpace: 'nowrap',
            }}
          >
            Diagnostic Imaging · 3D MPR Studio
          </span>
          <span
            style={{
              padding: '2px 8px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(16, 185, 129, 0.12)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              color: '#34d399',
              fontSize: '10px',
              fontWeight: 700,
              whiteSpace: 'nowrap',
            }}
          >
            ACR/RSNA · {engineState.reconstructionTimeMs / 1000}s
          </span>
        </div>
        <h2 style={{ fontSize: '15px', lineHeight: 1.3, fontWeight: 700, color: '#f8fafc', margin: 0 }}>
          Diagnostic Imaging &amp; Volumetric CT/MRI MPR Studio
        </h2>
        <p style={{ margin: 0, fontSize: '11.5px', color: '#94a3b8', lineHeight: 1.4 }}>
          Simulated Hounsfield Unit (HU) attenuation, 3-layer tissue penetration, and multi-planar reconstruction (Axial, Coronal, Sagittal).
        </p>
      </div>

      {/* Preset CT Diagnostic Windows Selector (Single-Row Scrollable Strip — no orphan 7th tile) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Diagnostic CT Window Presets
        </span>
        <div
          role="group"
          aria-label="Diagnostic CT window presets"
          style={{ display: 'flex', overflowX: 'auto', gap: '6px', paddingBottom: '4px', scrollbarWidth: 'thin' }}
        >
          {DIAGNOSTIC_CT_PRESETS.map((preset) => {
            const isSelected = preset.id === selectedPresetId
            return (
              <button
                key={preset.id}
                type="button"
                data-pmd-native="true"
                aria-pressed={isSelected}
                onClick={() => setSelectedPresetId(preset.id)}
                style={{
                  flex: '0 0 auto',
                  minWidth: '148px',
                  maxWidth: '185px',
                  textAlign: 'left',
                  padding: '7px 10px',
                  borderRadius: '10px',
                  border: isSelected ? '1px solid rgba(34, 211, 238, 0.55)' : '1px solid rgba(255, 255, 255, 0.08)',
                  backgroundColor: isSelected ? 'rgba(6, 182, 212, 0.16)' : 'rgba(255, 255, 255, 0.03)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: 600, color: isSelected ? '#a5f3fc' : '#f1f5f9', lineHeight: 1.25 }}>
                  {preset.name.split('(')[0].trim()}
                </div>
                <div style={{ fontSize: '10px', fontFamily: 'monospace', color: isSelected ? '#67e8f9' : '#94a3b8', marginTop: '3px', whiteSpace: 'nowrap' }}>
                  C: {preset.windowCenterHU} · W: {preset.windowWidthHU} HU
                </div>
              </button>
            )
          })}
        </div>
        <div style={{ fontSize: '11px', lineHeight: 1.4, color: '#cbd5e1', padding: '7px 10px', backgroundColor: 'rgba(255,255,255,0.025)', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.07)' }}>
          <strong style={{ color: '#67e8f9' }}>Clinical Indication:</strong> {activePreset.clinicalIndication} (Range: {activePreset.huMin} to {activePreset.huMax} HU)
        </div>
      </div>

      {/* Main Studio Workstage (Split Multi-Planar & Controls) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '10px' }}>
        {/* Left Column: Visual Raymarching Viewport */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            padding: '10px',
            backgroundColor: '#060a10',
            borderRadius: '10px',
            border: '1px solid rgba(255, 255, 255, 0.08)',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#67e8f9', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Multi-Planar Projection · {mprCoords.planeName}
            </span>
            <div role="group" aria-label="Multi-planar projection view" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
              {(['VOLUMETRIC_3D', 'AXIAL', 'CORONAL', 'SAGITTAL'] as MultiPlanarViewMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  data-pmd-native="true"
                  aria-pressed={viewMode === mode}
                  onClick={() => setViewMode(mode)}
                  style={{
                    flex: '1 1 auto',
                    padding: '5px 8px',
                    fontSize: '10.5px',
                    fontWeight: 600,
                    borderRadius: '7px',
                    border: viewMode === mode ? '1px solid rgba(34, 211, 238, 0.55)' : '1px solid rgba(255, 255, 255, 0.1)',
                    backgroundColor: viewMode === mode ? 'rgba(6, 182, 212, 0.2)' : 'rgba(255, 255, 255, 0.03)',
                    color: viewMode === mode ? '#a5f3fc' : '#cbd5e1',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {mode === 'VOLUMETRIC_3D' ? '3D Volume' : mode === 'AXIAL' ? 'Axial' : mode === 'CORONAL' ? 'Coronal' : 'Sagittal'}
                </button>
              ))}
            </div>
          </div>

          {/* SVG Multi-Planar Raymarching Simulator Display */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: '200px',
              backgroundColor: '#020408',
              borderRadius: '8px',
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}
          >
            <svg
              viewBox="-120 -120 240 240"
              role="img"
              aria-label="KaloLumen volumetric raymarching projection"
              style={{ width: '100%', height: '100%' }}
            >
              <defs>
                <radialGradient id="sssGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="#0284c7" stopOpacity={0} />
                </radialGradient>
              </defs>
              {/* Outer Bounding Volume Box */}
              <rect x="-80" y="-80" width="160" height="160" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1" strokeDasharray="4 4" />
              {/* Layer 1: Skin & Subcutaneous Fat */}
              {layer1Visible && (
                <ellipse cx="0" cy="0" rx="72" ry="72" fill="none" stroke="rgba(244, 114, 182, 0.6)" strokeWidth="8" opacity={layer1Opacity} />
              )}
              {/* Layer 2: Visceral Parenchyma & Myocardium */}
              {layer2Visible && (
                <rect x="-50" y="-50" width="100" height="100" rx="16" fill="rgba(239, 68, 68, 0.25)" stroke="#ef4444" strokeWidth="2" opacity={layer2Opacity} />
              )}
              {/* Layer 3: Bone & Vascular Tree */}
              {layer3Visible && (
                <circle cx="0" cy="0" r="22" fill="rgba(255, 255, 255, 0.85)" stroke="#38bdf8" strokeWidth="2.5" opacity={layer3Opacity} />
              )}
              {/* Directional Light Vector Ray */}
              <line
                x1={-lightVector[0] * 100}
                y1={-lightVector[1] * 100}
                x2={0}
                y2={0}
                stroke="#facc15"
                strokeWidth="2"
                strokeDasharray="3 3"
              />
              <circle cx={-lightVector[0] * 100} cy={-lightVector[1] * 100} r="5" fill="#facc15" />
              {/* Slice Cutline in MPR modes */}
              {viewMode !== 'VOLUMETRIC_3D' && (
                <line x1="-80" y1={(sliceOffset - 0.5) * 160} x2="80" y2={(sliceOffset - 0.5) * 160} stroke="#38bdf8" strokeWidth="2" />
              )}
            </svg>
            <div style={{ position: 'absolute', bottom: '6px', left: '8px', fontSize: '9.5px', color: '#94a3b8', fontFamily: 'monospace' }}>
              Ray Hit: {rayHit.hit ? `tNear=${rayHit.tNear} tFar=${rayHit.tFar}` : 'No Intersection'} · Slice: <span className="font-[var(--font-angka)]">{mprCoords.sliceIndex}</span> (<span className="font-[var(--font-angka)]">{mprCoords.sliceMm}</span>mm)
            </div>
          </div>

          {/* Slice Offset Slider for MPR */}
          {viewMode !== 'VOLUMETRIC_3D' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#cbd5e1' }}>
                <span>Slice Position: <span className="font-[var(--font-angka)]">{mprCoords.sliceMm}</span> mm</span>
                <span>Voxel: <span className="font-[var(--font-angka)]">{mprCoords.sliceIndex}</span> / <span className="font-[var(--font-angka)]">{mprCoords.axisDimensionPx}</span></span>
              </div>
              <input
                type="range"
                data-pmd-native="true"
                min={0}
                max={1}
                step={0.005}
                value={sliceOffset}
                aria-label="Multi-planar slice offset"
                onChange={(e) => setSliceOffset(parseFloat(e.target.value))}
                style={{ width: '100%', accentColor: '#22d3ee', colorScheme: 'dark', marginTop: '4px', cursor: 'pointer' }}
              />
            </div>
          )}
        </div>

        {/* Right Column: Biophysical Optical & Shading Controls */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            padding: '10px',
            backgroundColor: 'rgba(255, 255, 255, 0.025)',
            borderRadius: '10px',
            border: '1px solid rgba(255, 255, 255, 0.08)',
          }}
        >
          <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#67e8f9', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Biophysical Optical &amp; Subsurface Controls
          </span>

          {/* Light Angles */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#e2e8f0' }}>
                <span>Azimuth</span>
                <span className="font-[var(--font-angka)]" style={{ color: '#67e8f9', fontWeight: 700 }}>{azimuth}°</span>
              </div>
              <input
                type="range"
                data-pmd-native="true"
                min={0}
                max={360}
                value={azimuth}
                aria-label="Light azimuth angle"
                onChange={(e) => setAzimuth(parseInt(e.target.value, 10))}
                style={{ width: '100%', accentColor: '#22d3ee', colorScheme: 'dark', cursor: 'pointer' }}
              />
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#e2e8f0' }}>
                <span>Elevation</span>
                <span className="font-[var(--font-angka)]" style={{ color: '#67e8f9', fontWeight: 700 }}>{elevation}°</span>
              </div>
              <input
                type="range"
                data-pmd-native="true"
                min={-90}
                max={90}
                value={elevation}
                aria-label="Light elevation angle"
                onChange={(e) => setElevation(parseInt(e.target.value, 10))}
                style={{ width: '100%', accentColor: '#22d3ee', colorScheme: 'dark', cursor: 'pointer' }}
              />
            </div>
          </div>

          {/* 3-Layer Density Toggles */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span style={{ fontSize: '10px', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              3-Layer Density Thresholds &amp; Opacities
            </span>

            {/* Layer 1 */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', cursor: 'pointer', minWidth: 0 }}>
                <input type="checkbox" checked={layer1Visible} onChange={(e) => setLayer1Visible(e.target.checked)} style={{ accentColor: '#f472b6', colorScheme: 'dark', cursor: 'pointer' }} />
                <span style={{ color: '#f9a8d4' }}>Skin &amp; Fat (-300..20 HU)</span>
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                <span className="font-[var(--font-angka)]" style={{ color: '#f9a8d4', fontSize: '10.5px', minWidth: '30px', textAlign: 'right' }}>
                  {Math.round(layer1Opacity * 100)}%
                </span>
                <input
                  type="range"
                  data-pmd-native="true"
                  min={0}
                  max={1}
                  step={0.05}
                  value={layer1Opacity}
                  disabled={!layer1Visible}
                  aria-label="Skin and subcutaneous fat opacity"
                  onChange={(e) => setLayer1Opacity(parseFloat(e.target.value))}
                  style={{ width: '82px', accentColor: '#f472b6', colorScheme: 'dark', cursor: 'pointer' }}
                />
              </div>
            </div>

            {/* Layer 2 */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', cursor: 'pointer', minWidth: 0 }}>
                <input type="checkbox" checked={layer2Visible} onChange={(e) => setLayer2Visible(e.target.checked)} style={{ accentColor: '#fb7185', colorScheme: 'dark', cursor: 'pointer' }} />
                <span style={{ color: '#fca5a5' }}>Viscera &amp; Muscle (20..199 HU)</span>
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                <span className="font-[var(--font-angka)]" style={{ color: '#fca5a5', fontSize: '10.5px', minWidth: '30px', textAlign: 'right' }}>
                  {Math.round(layer2Opacity * 100)}%
                </span>
                <input
                  type="range"
                  data-pmd-native="true"
                  min={0}
                  max={1}
                  step={0.05}
                  value={layer2Opacity}
                  disabled={!layer2Visible}
                  aria-label="Viscera and muscle opacity"
                  onChange={(e) => setLayer2Opacity(parseFloat(e.target.value))}
                  style={{ width: '82px', accentColor: '#fb7185', colorScheme: 'dark', cursor: 'pointer' }}
                />
              </div>
            </div>

            {/* Layer 3 */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', cursor: 'pointer', minWidth: 0 }}>
                <input type="checkbox" checked={layer3Visible} onChange={(e) => setLayer3Visible(e.target.checked)} style={{ accentColor: '#22d3ee', colorScheme: 'dark', cursor: 'pointer' }} />
                <span style={{ color: '#7dd3fc' }}>Cortical Bone &amp; Vessels (200..3000 HU)</span>
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                <span className="font-[var(--font-angka)]" style={{ color: '#7dd3fc', fontSize: '10.5px', minWidth: '30px', textAlign: 'right' }}>
                  {Math.round(layer3Opacity * 100)}%
                </span>
                <input
                  type="range"
                  data-pmd-native="true"
                  min={0}
                  max={1}
                  step={0.05}
                  value={layer3Opacity}
                  disabled={!layer3Visible}
                  aria-label="Cortical bone and vessels opacity"
                  onChange={(e) => setLayer3Opacity(parseFloat(e.target.value))}
                  style={{ width: '82px', accentColor: '#22d3ee', colorScheme: 'dark', cursor: 'pointer' }}
                />
              </div>
            </div>
          </div>

          {/* Subsurface Optical Penetration Depth Metrics */}
          <div style={{ padding: '8px', borderRadius: '8px', backgroundColor: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.07)' }}>
            <div style={{ fontSize: '10px', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '5px', letterSpacing: '0.04em' }}>
              Subsurface Scattering (d_pen) &amp; Transmittance
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '6px', fontSize: '11px' }}>
              <div>
                <div style={{ color: '#94a3b8', fontSize: '10px' }}>Skin d_pen</div>
                <strong className="font-[var(--font-angka)]" style={{ color: '#f9a8d4' }}>{skinPen}mm</strong>
                <div className="font-[var(--font-angka)]" style={{ fontSize: '10px', color: '#94a3b8' }}>T_d: {Math.round(skinTransmittance * 100)}%</div>
              </div>
              <div>
                <div style={{ color: '#94a3b8', fontSize: '10px' }}>Viscera d_pen</div>
                <strong className="font-[var(--font-angka)]" style={{ color: '#fca5a5' }}>{visceraPen}mm</strong>
                <div className="font-[var(--font-angka)]" style={{ fontSize: '10px', color: '#94a3b8' }}>T_d: {Math.round(visceraTransmittance * 100)}%</div>
              </div>
              <div>
                <div style={{ color: '#94a3b8', fontSize: '10px' }}>Bone d_pen</div>
                <strong className="font-[var(--font-angka)]" style={{ color: '#7dd3fc' }}>{bonePen}mm</strong>
                <div style={{ fontSize: '10px', color: '#94a3b8' }}>High scatter</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Governance Tag */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '4px 12px', fontSize: '10px', color: '#94a3b8', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '8px' }}>
        <span>Truth Class: <code>{engineState.truthClass}</code> · Never Manufactures Biomarkers</span>
        <span>KaloLumen 3-Layer Raymarching OS</span>
      </div>
    </div>
  )
}

export { KaloLumenVolumetricStudio as DiagnosticImagingVolumetricStudio }

