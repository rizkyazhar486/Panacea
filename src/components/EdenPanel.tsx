import { Suspense, useEffect, useRef, type ComponentType } from 'react'
import { createPortal } from 'react-dom'

/**
 * Eden as a floating panel over the current superpage (blueprint: no separate
 * chat destination). It reuses the existing chat unchanged: same AI calls,
 * same patient-context rules, same disclaimers.
 */
// The chat itself is handed in by the composition root (src/main.tsx): a component may not import a page.
export function EdenPanel({ open, onClose, Chat }: { open: boolean; onClose: () => void; Chat: ComponentType }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[60] flex justify-end" data-eden-panel>
      <button type="button" aria-label="Close Eden" className="absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={onClose} />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Eden AI assistant"
        className="relative flex h-full w-full flex-col border-l border-black/10 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-white/10 dark:bg-neutral-950/95 sm:w-[440px]"
      >
        <header className="flex items-center justify-between border-b border-black/5 px-4 py-3 dark:border-white/10">
          <p className="text-[15px] font-semibold text-neutral-900 dark:text-white">Eden</p>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close Eden" className="grid h-11 w-11 place-items-center rounded-full text-neutral-600 hover:bg-black/5 dark:text-neutral-300 dark:hover:bg-white/10">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-hidden p-3">
          <Suspense fallback={<p className="p-4 text-sm text-neutral-500">Loading Eden…</p>}>
            <Chat />
          </Suspense>
        </div>
      </section>
    </div>,
    document.body,
  )
}
