// Home's first screen: the reference atlas body in the middle, the body systems on the left, and the selected system
// plus the resting whole-body values on the right. Tap a marker on the body (or a system in the list) to select it,
// tap Open to go into it.
//
// Clinical presentation: a plain anatomical render, neutral markers, tabular values. No glow, HUD or motion effects.
// Truth classes on this surface: the body is the shipped Z-Anatomy atlas (reference anatomy, not the viewer's body;
// rendered by scripts/bangun/bake-home-body.mjs), and every number comes from the whole-body simulator at rest and
// is labelled "simulated". Nothing here is a measurement of the person looking at it.

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import type { BodySystemId } from '../../data/bodySystems.ts'
import { HOME_BODY_IMAGE } from '../../data/homeBodyAnchors.ts'
import { HOME_RESTING_VITALS, HOME_VENTRICLE_TRACE } from '../../data/homeBodySnapshot.ts'
import { HOME_SYSTEMS, cardPlacement, type HomeSystem } from '../../engine/home-hero/homeBodyStage.ts'
import { SystemGlyph } from '../SystemGlyph.tsx'
import './livingBodyHero.css'

const TRACE = HOME_VENTRICLE_TRACE
const VITALS = HOME_RESTING_VITALS
const BASE = import.meta.env.BASE_URL ?? '/'
const IMAGE_SRC = `${BASE}${HOME_BODY_IMAGE.src}`

function VolumeTrace() {
  if (!TRACE) return null
  return (
    <figure className="lbh-trace">
      <figcaption>Left ventricular volume, one cycle (simulated)</figcaption>
      <svg viewBox="0 0 160 44" preserveAspectRatio="none" aria-hidden>
        <path d={TRACE.d} />
      </svg>
      <dl className="lbh-trace-values">
        <div><dt>EDV</dt><dd>{TRACE.edvMl} mL</dd></div>
        <div><dt>ESV</dt><dd>{TRACE.esvMl} mL</dd></div>
        <div><dt>EF</dt><dd>{TRACE.ejectionFractionPct}%</dd></div>
      </dl>
    </figure>
  )
}

function Detail({ system }: { system: HomeSystem }) {
  return (
    <div className="lbh-panel lbh-detail" data-detail={system.id}>
      <div className="lbh-detail-head">
        <SystemGlyph system={system.id} size={20} />
        <h3>{system.label}</h3>
        <Link to={`/tubuh?system=${system.id}`} className="lbh-detail-open" data-open-system={system.id}>
          Open <span className="sr-only">{system.label}</span><span aria-hidden>→</span>
        </Link>
      </div>
      {system.id === 'cardiovascular' && <VolumeTrace />}
      {!system.inAtlas && <p className="lbh-detail-note">Region marker only. This system is not yet modelled in the 3D atlas.</p>}
    </div>
  )
}

function RestingValues() {
  return (
    <div className="lbh-panel">
      <div className="lbh-panel-head">
        {/* The simulator models a resting adult; these are not reference values for infants, children or pregnancy. */}
        <h3>Resting values · adult</h3>
        <span className="lbh-badge" title="Values from the whole-body simulator for a resting adult, not your measurements">Simulated</span>
      </div>
      <table className="lbh-vitals">
        <tbody>
          {VITALS.map((v) => (
            <tr key={v.key} data-vital={v.key}>
              <th scope="row">{v.label}</th>
              <td><b>{v.value}</b> <span>{v.unit}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function LivingBodyHero() {
  const [selected, setSelected] = useState<BodySystemId>('cardiovascular')
  const stageRef = useRef<HTMLDivElement>(null)
  const tagRef = useRef<HTMLDivElement>(null)
  const [geom, setGeom] = useState<{ selected: BodySystemId; stage: { w: number; h: number }; tag: { w: number; h: number }; px: number; py: number } | null>(null)

  // The label follows the SELECTED marker's layout position; it re-measures on resize and on every selection.
  useEffect(() => {
    const stage = stageRef.current, tag = tagRef.current
    if (!stage || !tag) return
    const measure = () => {
      const spot = stage.querySelector<HTMLElement>(`[data-spot="${selected}"]`)
      const box = spot?.offsetParent as HTMLElement | null
      if (!spot || !box) return
      const next = {
        selected,
        stage: { w: stage.offsetWidth, h: stage.offsetHeight },
        tag: { w: tag.offsetWidth, h: tag.offsetHeight },
        px: box.offsetLeft + spot.offsetLeft + spot.offsetWidth / 2,
        py: box.offsetTop + spot.offsetTop + spot.offsetHeight / 2,
      }
      setGeom(previous => previous?.selected === next.selected &&
        previous.stage.w === next.stage.w && previous.stage.h === next.stage.h &&
        previous.tag.w === next.tag.w && previous.tag.h === next.tag.h &&
        previous.px === next.px && previous.py === next.py ? previous : next)
    }
    // ResizeObserver delivers its first measurement after layout. Avoid a
    // duplicate synchronous layout read immediately after the React commit.
    if (typeof ResizeObserver === 'undefined') { measure(); return }
    const ro = new ResizeObserver(measure)
    ro.observe(stage); ro.observe(tag)
    return () => ro.disconnect()
  }, [selected])

  const system = HOME_SYSTEMS.find((s) => s.id === selected) ?? HOME_SYSTEMS[0]
  const place = geom && geom.selected === selected ? cardPlacement(geom.px, geom.py, geom.tag, geom.stage, 14) : null

  return (
    // data-pmd-unclamped: the site-wide tap-to-explain script must not turn table and label text into tiny buttons.
    <section className="lbh" aria-labelledby="lbh-title" data-living-body-hero data-pmd-unclamped="true">
      <header className="lbh-head">
        <div>
          <h2 id="lbh-title">Body overview</h2>
          <p>Reference anatomy with simulated resting physiology</p>
        </div>
        <nav aria-label="Lenses" className="lbh-lenses">
          <Link to="/fitness-hub">Your Body</Link>
          <Link to="/clinical-hub">Clinical</Link>
          <Link to="/?t=for-you">For You</Link>
        </nav>
        <Link to="/body-exposure" className="lbh-cta" data-hero-cta>Open 3D atlas</Link>
      </header>

      <div className="lbh-layout">
        <nav className="lbh-systems" aria-label="Body systems">
          {HOME_SYSTEMS.map((s) => (
            <button
              key={s.id}
              type="button"
              data-pmd-native="true"
              className="lbh-system"
              data-chip={s.id}
              aria-pressed={s.id === selected}
              onClick={() => setSelected(s.id)}
            >
              <SystemGlyph system={s.id} size={18} />
              <span>{s.label}</span>
            </button>
          ))}
        </nav>

        <div ref={stageRef} className="lbh-stage">
          <div className="lbh-bodybox">
            <img
              src={IMAGE_SRC}
              width={HOME_BODY_IMAGE.width}
              height={HOME_BODY_IMAGE.height}
              alt="Reference human body, Z-Anatomy atlas: bone, muscle, vessels and nerves"
              decoding="async"
              loading="lazy"
              draggable={false}
              className="lbh-body"
            />
            {HOME_SYSTEMS.map((s) => (
              // Some organs sit ~13 px apart on a phone, too close to be separate tap targets. The markers are a pointer
              // shortcut only; the system list is the accessible control for the same choice.
              <span
                key={s.id}
                className="lbh-spot"
                data-spot={s.id}
                data-gap={s.inAtlas ? undefined : 'true'}
                data-active={s.id === selected ? 'true' : undefined}
                aria-hidden
                onClick={() => setSelected(s.id)}
                style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%` } as CSSProperties}
              />
            ))}
          </div>

          {place && geom && (
            <svg className="lbh-link" aria-hidden width={geom.stage.w} height={geom.stage.h}>
              <line x1={geom.px} y1={geom.py} x2={place.side === 'right' ? place.left : place.left + geom.tag.w} y2={place.top + geom.tag.h / 2} />
            </svg>
          )}
          <div
            ref={tagRef}
            key={system.id}
            className="lbh-tag"
            data-tag={system.id}
            style={place ? { left: place.left, top: place.top } : { visibility: 'hidden' }}
          >
            {system.label}
          </div>
        </div>

        <aside className="lbh-side">
          <Detail key={system.id} system={system} />
          <RestingValues />
        </aside>
      </div>
      <small className="lbh-credit">Anatomy: Z-Anatomy, CC BY-SA 4.0. Reference model, not patient-specific.</small>
    </section>
  )
}

export default LivingBodyHero
