// How each place on the atlas was left, so going back finds it that way: the structure that was selected and where
// the camera stood. Kept for this visit only; nothing is stored. Pure: no DOM, clock or randomness.
//
// A place can be left in two ways. A button or a tap on a mesh says so first (`leaving`), before the state changes;
// the browser's own Back only shows up as a new address (`arrived`), when the old state is still the last one seen.

export interface PlaceMemory<View> {
  /** Called just before the stage itself changes the place. */
  leaving(from: string, to: string, view: () => View): void
  /** Called once the address names another place. Returns how that place was left when this is a way back to it. */
  arrived(from: string, to: string, view: () => View, back: boolean): View | null
}

export function createPlaceMemory<View>(): PlaceMemory<View> {
  const views = new Map<string, View>()
  let leftFrom: string | null = null
  return {
    leaving(from, to, view) {
      if (from === to) return
      views.set(from, view())
      leftFrom = from
    },
    arrived(from, to, view, back) {
      if (from !== to && leftFrom !== from) views.set(from, view())
      leftFrom = null
      return back ? views.get(to) ?? null : null
    },
  }
}
