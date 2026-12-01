import { useState, useRef, type DragEvent, type ChangeEvent } from 'react'
import { useAdaptive } from './useAdaptive'

export interface AdaptiveFileUploadProps {
  onFilesSelected: (files: File[]) => void
  accept?: string
  maxSizeMb?: number
  label?: string
  helperText?: string
  className?: string
}

export function AdaptiveFileUpload({
  onFilesSelected,
  accept = 'image/*,application/pdf',
  maxSizeMb = 15,
  label = 'Unggah Hasil Laboratorium / Berkas Medis',
  helperText = 'Format PDF, JPG, atau PNG (Maks. 15MB)',
  className = '',
}: AdaptiveFileUploadProps) {
  const { isDesktop } = useAdaptive()
  const [isDragging, setIsDragging] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    setErrorMsg(null)
    const valid: File[] = []
    const rejected: string[] = []
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i]
      if (file.size <= maxSizeMb * 1024 * 1024) {
        valid.push(file)
      } else {
        rejected.push(file.name)
      }
    }
    if (rejected.length > 0) {
      setErrorMsg(`Berkas melebihi batas ${maxSizeMb}MB: ${rejected.join(', ')}`)
    }
    if (valid.length > 0) onFilesSelected(valid)
  }

  // ── DESKTOP: Quiet macOS Drag-and-Drop Zone ────────────────────────
  if (isDesktop) {
    const onDragOver = (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      setIsDragging(true)
    }
    const onDragLeave = () => setIsDragging(false)
    const onDrop = (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      setIsDragging(false)
      handleFiles(e.dataTransfer.files)
    }

    return (
      <div data-pmd-unclamped="true" data-pmd-liquid="off" className={className}>
        <div
          role="button"
          tabIndex={0}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              fileInputRef.current?.click()
            }
          }}
          className="group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
          style={{
            backgroundColor: isDragging ? 'var(--accent-brand-soft)' : 'var(--surface-secondary)',
            borderColor: isDragging ? 'var(--accent-brand-solid)' : 'var(--separator-strong)',
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={accept}
            multiple
            className="hidden"
            onChange={(e: ChangeEvent<HTMLInputElement>) => handleFiles(e.target.files)}
          />
          <div
            className="grid h-11 w-11 place-items-center rounded-2xl transition-transform duration-200 group-hover:scale-105"
            style={{ backgroundColor: 'var(--accent-brand-soft)', color: 'var(--accent-brand)' }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          </div>
          <p className="pmd-type-title mt-3 text-sm font-semibold">{label}</p>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
            Tarik &amp; lepas berkas ke sini, atau{' '}
            <span className="font-semibold underline underline-offset-2" style={{ color: 'var(--accent-brand)' }}>
              pilih dari komputer
            </span>
          </p>
          <span className="mt-2 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
            {helperText}
          </span>
        </div>
        {errorMsg && (
          <p role="alert" className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">
            {errorMsg}
          </p>
        )}
      </div>
    )
  }

  // ── MOBILE: iOS Native Camera vs Gallery Action Card ───────────────
  return (
    <div
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className={`pmd-surface-card flex flex-col gap-3 p-4 ${className}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e: ChangeEvent<HTMLInputElement>) => handleFiles(e.target.files)}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e: ChangeEvent<HTMLInputElement>) => handleFiles(e.target.files)}
      />

      <div className="text-center">
        <h5 className="pmd-type-title text-sm font-semibold">{label}</h5>
        <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
          {helperText}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          data-pmd-native="true"
          onClick={() => cameraInputRef.current?.click()}
          className="pmd-btn-primary flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full px-3 text-xs font-semibold"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
            <circle cx="12" cy="13" r="3" />
          </svg>
          <span>Foto Kamera</span>
        </button>

        <button
          type="button"
          data-pmd-native="true"
          onClick={() => fileInputRef.current?.click()}
          className="pmd-btn-secondary flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full px-3 text-xs font-semibold"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
          </svg>
          <span>Galeri / PDF</span>
        </button>
      </div>

      {errorMsg && (
        <p role="alert" className="text-center text-xs font-medium text-rose-600 dark:text-rose-400">
          {errorMsg}
        </p>
      )}
    </div>
  )
}
