import { Children, isValidElement, useEffect, useMemo, useRef, type ReactElement, type ReactNode } from 'react'
import { Routes, useLocation } from 'react-router-dom'
import { findStaticRoute, hashIsAhead, indexStaticRoutes } from '../shared/kernel/staticRouteIndex'

/** `<Routes>` dengan jalan pintas untuk alamat statis; alamat lain memakai tabel lengkap seperti biasa. */
export function AppRoutes({ children }: { children: ReactNode }) {
  const location = useLocation()
  // HashRouter membaca alamat saat mulai menggambar dan baru mendengarkan sesudah gambar pertama terpasang. Gambar pertama
  // bisa berhenti sejenak (transisi), jadi perpindahan di sela itu hilang: alamat berganti, layar tetap yang lama.
  // Efek ini berjalan setelah router mendengarkan, lalu menyusulkan perpindahan yang terlewat, sekali saja.
  const first = useRef(location)
  useEffect(() => {
    if (hashIsAhead(window.location.hash, first.current)) window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }))
  }, [])
  const index = useMemo(() => indexStaticRoutes(Children.toArray(children)
    .filter((child): child is ReactElement<{ path: string }> => isValidElement<{ path?: unknown }>(child) && typeof child.props.path === 'string')
    .map((route) => ({ path: route.props.path, route }))), [children])
  return <Routes>{findStaticRoute(index, location.pathname) ?? children}</Routes>
}
