/**
 * Which views the personal body surface may open, per superpage.
 *
 * The Clinical view of the personal body runs the pathophysiology projector,
 * whose disease-twin bridge can load the active patient's EMR record (name,
 * weight, primary diagnosis). That belongs to the Clinical superpage. For You
 * is the isolated personal space behind the hard PHI firewall, so a surface
 * mounted there is `firewalled`: it never offers or opens the Clinical view,
 * and links out to the Clinical superpage instead.
 */
export type PersonalBodyFocus = 'identity' | 'anatomy' | 'clinical'

export type PersonalBodyClinicalAccess = 'inline' | 'firewalled'

export type PersonalBodyMode = 'full' | 'overview'

export type PersonalBodyProjectorDomain = 'personal-avatar' | 'anatomy' | 'pathophysiology'

export const PERSONAL_BODY_FOCUS: ReadonlyArray<{ id: PersonalBodyFocus; label: string }> = [
  { id: 'identity', label: 'You' },
  { id: 'anatomy', label: 'Anatomy' },
  { id: 'clinical', label: 'Clinical' },
]

/** Where a firewalled surface sends the person for clinical context. */
export const PERSONAL_BODY_CLINICAL_ROUTE = '/clinical-hub'

export function personalBodyFocusOptions(
  access: PersonalBodyClinicalAccess,
): ReadonlyArray<{ id: PersonalBodyFocus; label: string }> {
  return access === 'firewalled'
    ? PERSONAL_BODY_FOCUS.filter((item) => item.id !== 'clinical')
    : PERSONAL_BODY_FOCUS
}

/** The view actually shown for a requested focus; a firewalled surface falls back to the person. */
export function resolvePersonalBodyFocus(
  requested: PersonalBodyFocus,
  mode: PersonalBodyMode,
  access: PersonalBodyClinicalAccess,
): PersonalBodyFocus {
  if (mode === 'overview') return 'identity'
  if (requested === 'clinical' && access === 'firewalled') return 'identity'
  return requested
}

export function personalBodyProjectorDomain(
  requested: PersonalBodyFocus,
  mode: PersonalBodyMode,
  access: PersonalBodyClinicalAccess,
): PersonalBodyProjectorDomain {
  const focus = resolvePersonalBodyFocus(requested, mode, access)
  if (mode === 'overview') return 'personal-avatar'
  if (focus === 'clinical') return 'pathophysiology'
  if (focus === 'anatomy') return 'anatomy'
  return 'personal-avatar'
}
