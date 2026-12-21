// The patient link path for Visual Consultation. Kept apart from the screen
// helpers so the always-loaded shell pulls in this one check and nothing else.

/** The hash route a patient opens. The server returns the same path on approve. */
export const VISUAL_CONSULT_ROUTE_PREFIX = '/konsultasi-visual/'

export function isVisualConsultSharePath(pathname: string): boolean {
  return pathname.startsWith(VISUAL_CONSULT_ROUTE_PREFIX) && pathname.length > VISUAL_CONSULT_ROUTE_PREFIX.length
}
