// Do not turn lost instrumentation into a positive click result.
export function judgeWalkPress(before, after, { networkDelta, sideDelta, selected, key }) {
  if (!after) return 'not judged: post-click observation unavailable'
  const direct = after.hash !== before.hash || after.dialogs !== before.dialogs || (!before.focusInput && after.focusInput) || sideDelta > 0
  const observed = before.observed && Number.isFinite(after.hits)
  if (direct || (observed && (after.hits > 0 || networkDelta > 0))) return 'ok'
  if (!observed) return 'not judged: DOM observer unavailable'
  if (selected) return 'ok (already selected)'
  if (/^BUTTON\|Reset/.test(key)) return 'not judged: a reset with nothing changed yet'
  return 'DEAD'
}
