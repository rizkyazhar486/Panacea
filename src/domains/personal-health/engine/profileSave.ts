// The health form is filled from the account copy. When that copy has not arrived, saving the form as it stands would replace
// the account's numbers and trend history with whatever this device happens to hold, so only the person's own edits may go over it.
export interface TrendRow { date: string }

const defined = <T extends object>(row: T) => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined)) as T
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** One row per day, oldest first. A later row adds to that day and never removes what the day already held. */
export function mergeTrend<R extends TrendRow>(...sources: (readonly R[] | undefined)[]): R[] {
  const days = new Map<string, R>()
  for (const row of sources.flatMap((s) => (Array.isArray(s) ? s : []))) {
    if (row?.date) days.set(row.date, { ...days.get(row.date), ...defined(row) } as R)
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-90)
}

/** The account copy with the edits made on this page: every field that differs from what the form opened with. */
export function editsOverAccount<P extends { history?: TrendRow[] }>(account: Partial<P>, opened: Partial<P>, form: P): P {
  const edits = Object.fromEntries(Object.entries(form).filter(([key, value]) => key !== 'history' && !same(value, opened[key as keyof P])))
  return { ...form, ...account, ...edits, history: mergeTrend(form.history, account.history) } as P
}
