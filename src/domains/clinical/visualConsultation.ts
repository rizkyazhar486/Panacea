// No patient inputs, account identifiers, payment writes or persisted approvals.
export const handoutPath = '/edukasi/koroner/'
export const publicHandout = 'https://panaceamed.id' + handoutPath
export const prompts: Record<string, string> = {
  problem: 'Apa yang menyempit dan bagaimana pengaruhnya terhadap aliran darah?',
  plan: 'Apa bedanya fungsi statin dan ring? Apa langkah berikut yang disepakati?',
  safety: 'Kapan dan ke mana Anda akan mencari pertolongan sesuai arahan dokter?',
}

export function canShare(ids: string[], understood: string[], reviewed: boolean, origin: string) {
  return origin === new URL(publicHandout).origin && reviewed && ids.length > 0 &&
    Object.keys(prompts).every(id => ids.includes(id)) &&
    ids.every(id => Object.prototype.hasOwnProperty.call(prompts, id) && understood.includes(id))
}

// Indicative commercial terms only. An invoice never grants a clinical role.
export function draftTotal(seats: string, months: string, monthlyIdr: string) {
  if (![seats, months, monthlyIdr].every(s => /^[1-9][0-9]{0,15}$/.test(s))) return null
  const total = Number(seats) * Number(months) * Number(monthlyIdr)
  return Number.isSafeInteger(total) ? total : null
}
