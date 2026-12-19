import type { SuperPageId } from '../../../lib/superPages.ts'

/**
 * Eden is the floating AI layer over the superpages, but the assistant behind
 * it is the clinical chat (it can carry the active patient's context). The
 * hard PHI firewall keeps everything clinical out of For You, so Eden is
 * offered on Home, Body and Clinical and never on For You.
 */
export function edenAvailableOn(superPage: SuperPageId): boolean {
  return superPage !== 'for-you'
}
