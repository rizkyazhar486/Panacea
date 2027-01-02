import { useSyncExternalStore } from 'react'
import { onSimpleStartChange, usesSimpleView } from './simpleModeStorage'

/** Whether this account sees the simple view, kept current when the choice changes on any screen. */
export function useSimpleView(account: Parameters<typeof usesSimpleView>[0]): boolean {
  const read = () => usesSimpleView(account)
  return useSyncExternalStore(onSimpleStartChange, read, read)
}
