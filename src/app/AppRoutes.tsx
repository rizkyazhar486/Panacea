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

// Router dipasang dulu, kosong, supaya ia membaca alamat, menulis nomor riwayat, dan mendengarkan perubahan seperti biasa.
// Isinya baru digambar sesudah itu sebagai transisi: React memberi giliran ke masukan dan lukisan alih-alih satu tugas panjang,
// dan alamat yang berganti di tengahnya tetap sampai ke layar.
export function StartupRouter({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    startTransition(() => setReady(true))
  }, [])
  return <HashRouter>{ready ? children : null}</HashRouter>
}
