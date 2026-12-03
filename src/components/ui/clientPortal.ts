import type { ReactNode } from 'react'

type PortalFn = (children: ReactNode, container: Element) => ReactNode

const KEY = '__pmdClientCreatePortal'

/** Register React DOM createPortal from browser entry so shared UI primitives stay SSR-bundle safe. */
export function registerClientPortal(fn: PortalFn): void {
  ;(globalThis as Record<string, unknown>)[KEY] = fn
}

export function renderClientPortal(children: ReactNode, container: Element | null | undefined): ReactNode {
  if (!container) return children
  const fn = (globalThis as Record<string, unknown>)[KEY] as PortalFn | undefined
  return typeof fn === 'function' ? fn(children, container) : children
}
