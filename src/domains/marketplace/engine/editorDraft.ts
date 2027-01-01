// Unpublished educational draft: no uploader, AI review, patient identity,
// marketplace listing or generated Word file. Export keeps the entire text.
export interface EditorDraft {
  title: string
  specialty: string
  category: string
  exam: string
  body: string
}

export const EDITOR_DRAFT_FILENAME = 'panaceamed-education-draft.txt'

export function formatEditorDraft(draft: EditorDraft): string {
  return [
    'PANACEAMED — UNPUBLISHED EDUCATIONAL DRAFT',
    'Not submitted, reviewed, or published. Not a clinical record.',
    '',
    `Title: ${draft.title.trim()}`,
    `Specialty: ${draft.specialty.trim() || 'General'}`,
    `Category: ${draft.category}`,
    `Track: ${draft.exam}`,
    '',
    draft.body,
  ].join('\n')
}

type DraftAccount = { id?: string; email: string; role: string; loggedAt: string }

/** Private volatile binding, never sent, logged or persisted. The remembered
 * session must match the mounted author and remain within its existing 7-day TTL. */
export function editorSessionScope(
  read: (key: string) => string | null,
  expected: DraftAccount | null,
  requireToken: boolean,
  now = Date.now(),
): string | null {
  try {
    const raw = read('panaceamed.session.v1'), token = read('pmd-token')
    if (!raw || !expected || !Number.isFinite(now) || (requireToken && (!expected.id || !token))) return null
    const session = JSON.parse(raw)
    const account = session?.account
    if (!account || !expected.email.trim() || account.id !== expected.id || account.email !== expected.email ||
      account.role !== expected.role || account.loggedAt !== expected.loggedAt || !Number.isFinite(session.loginAt) ||
      session.loginAt > now || now - session.loginAt > 7 * 86400000) return null
    return JSON.stringify([raw, token])
  } catch { return null }
}
