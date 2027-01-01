import { Children, isValidElement, startTransition, useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react'
import { HashRouter, Routes, useLocation } from 'react-router-dom'
import { findStaticRoute, indexStaticRoutes } from '../shared/kernel/staticRouteIndex'

/** `<Routes>` dengan jalan pintas untuk alamat statis; alamat lain memakai tabel lengkap seperti biasa. */
export function AppRoutes({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const index = useMemo(() => indexStaticRoutes(Children.toArray(children)
    .filter((child): child is ReactElement<{ path: string }> => isValidElement<{ path?: unknown }>(child) && typeof child.props.path === 'string')
    .map((route) => ({ path: route.props.path, route }))), [children])
  return <Routes>{findStaticRoute(index, pathname) ?? children}</Routes>
}

// Commit the history listener before the first expensive render can yield.
// A navigation during that transition then updates React Router normally.
export function StartupRouter({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    startTransition(() => setReady(true))
  }, [])
  return <HashRouter>{ready ? children : null}</HashRouter>
}
