import { BODY_REGIONS, type Side } from './heardBody.ts'

/** The body render is 640 × 1251, so one percent of its height is almost two percent of its width. */
const HEIGHT_TO_WIDTH = 1251 / 640
/** Places a person points at. Finer ones (eyes, airways) are picked from the list instead. */
const TOUCHABLE = ['head', 'throat', 'chest', 'epigastrium', 'abdomen', 'lower-abdomen', 'shoulder', 'arm', 'hand', 'hip', 'thigh', 'knee', 'leg', 'foot']
/** How far outside a place a finger may land, as a multiple of its radius. */
const REACH = 1.8

export interface TouchedPlace { region: string; side?: Side }

/** The place under a finger, or null beside the body. `x` and `y` are percent of the picture. */
export function placeAt(x: number, y: number): TouchedPlace | null {
  let best: TouchedPlace | null = null
  let nearest = REACH
  for (const region of BODY_REGIONS) {
    if (!TOUCHABLE.includes(region.id)) continue
    for (const spot of region.spots) {
      const distance = Math.hypot(x - spot.x, (y - spot.y) * HEIGHT_TO_WIDTH) / spot.r
      if (distance < nearest) { nearest = distance; best = { region: region.id, side: spot.side } }
    }
  }
  return best
}

const SIDE = { id: { right: 'kanan', left: 'kiri' }, en: { right: 'right', left: 'left' } } as const

export function placeName({ region, side }: TouchedPlace, lang: 'id' | 'en'): string {
  const name = BODY_REGIONS.find((r) => r.id === region)!.name[lang]
  if (!side) return name
  return lang === 'id' ? `${name} ${SIDE.id[side]}` : `${SIDE.en[side][0].toUpperCase()}${SIDE.en[side].slice(1)} ${name.toLowerCase()}`
}
