import { useLayoutEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { OneShape } from '../OneShape'
import { hitungScrollAgarTerlihat } from '../../lib/railViewport'
import { isSpatialSurface } from '../../lib/superPages'
import '../../styles/superpage-cohesion-v1.css'

// Four destinations: Home, Body, Clinical, For You. "Your Body" and "Open 3D" were two doors to the same
// person; they are one Body now (owner directive: 1 user = 1 body = 1 page). Legacy body routes light Body.
const ZONES = [
  { to: '/', label: 'Home', queryAware: true },
  { to: '/fitness-hub', label: 'Body', queryAware: false },
  { to: '/clinical-hub', label: 'Clinical', queryAware: false },
  { to: '/?t=for-you', label: 'For You', queryAware: true },
] as const

// Latar zona aktif adalah satu bentuk bersama (OneShape) yang meluncur antar zona.
const activeClass = 'border-transparent text-neutral-950 dark:text-neutral-950'
const idleClass = 'border-transparent bg-transparent text-neutral-600 hover:text-neutral-900 hover:bg-black/[.04] dark:text-white/60 dark:hover:text-white dark:hover:bg-white/[.045]'

export function PanaceaZoneNav() {
  const location = useLocation()
  const pathname = location.pathname
  const forYouActive =
    (pathname === '/' && new URLSearchParams(location.search).get('t') === 'for-you') ||
    pathname === '/for-you'
  const isHomeActive = pathname === '/' && !forYouActive
  const isBodyActive = pathname === '/fitness-hub' || pathname === '/fitness' || pathname === '/tubuh' || pathname === '/body'
    || pathname.startsWith('/body-exposure') || pathname.startsWith('/body-explorer')
  const isClinicalActive = pathname === '/clinical-hub' || pathname === '/clinical' || pathname === '/clinical/patients' || pathname === '/emr'

  const isZoneActive = (to: string, isActive: boolean) => {
    if (to === '/?t=for-you') return forYouActive
    if (to === '/') return isHomeActive
    if (to === '/fitness-hub') return isBodyActive
    if (to === '/clinical-hub') return isClinicalActive
    return isActive
  }

  const railRef = useRef<HTMLDivElement | null>(null)

  useLayoutEffect(() => {
    const rail = railRef.current
    const active = rail?.querySelector<HTMLElement>('[data-panacea-zone-active="true"]')
    if (!rail || !active) return
    const railBox = rail.getBoundingClientRect()
    const itemBox = active.getBoundingClientRect()
    const next = hitungScrollAgarTerlihat({
      viewportWidth: rail.clientWidth,
      scrollWidth: rail.scrollWidth,
      itemLeft: rail.scrollLeft + itemBox.left - railBox.left,
      itemWidth: itemBox.width,
      currentScrollLeft: rail.scrollLeft,
    })
    if (Math.abs(next - rail.scrollLeft) > 1) rail.scrollLeft = next
  }, [location.pathname, location.search])

  // The shell already shows the four superpages; only a phone on a full-screen 3D surface loses its bottom bar.
  if (!isSpatialSurface(pathname, location.search)) return null

  return (
    <nav
      className="relative mx-auto flex min-h-[52px] w-full md:hidden items-center justify-center rounded-[20px] border border-black/[.06] bg-slate-900/[.055] p-1.5 backdrop-blur-xl dark:border-white/[.08] dark:bg-[#01040a]/90 dark:shadow-[0_12px_36px_rgba(0,0,0,.22)] sm:mx-0 sm:min-h-[56px] sm:w-auto sm:max-w-fit"
      aria-label="Panacea super pages"
    >
      <div
        ref={railRef}
        data-one-shape="explicit"
        data-panacea-zone-rail="v1"
        className="grid w-full min-w-0 grid-cols-4 items-center gap-1 overflow-visible sm:flex sm:w-auto sm:justify-center sm:gap-1.5"
      >
        <OneShape />
        {ZONES.map((zone) => (
          <NavLink
            key={zone.to}
            to={zone.to}
            end={zone.to === '/'}
            data-one-shape-active={String(isZoneActive(zone.to, location.pathname === zone.to))}
            data-panacea-zone-active={String(isZoneActive(zone.to, location.pathname === zone.to))}
            style={{ border: '1px solid transparent' }}
            className={({ isActive }) => {
              const selected = isZoneActive(zone.to, isActive)
              return `grid h-11 min-w-[74px] shrink-0 place-items-center rounded-[14px] px-2 text-[11px] font-bold transition duration-200 active:scale-[.98] sm:min-w-[92px] sm:px-3.5 sm:text-[12px] ${selected ? activeClass : idleClass}`
            }}
          >
            {zone.label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

export default PanaceaZoneNav
