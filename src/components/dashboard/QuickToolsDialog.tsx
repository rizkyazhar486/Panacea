import { useEffect } from 'react'
import { AdaptiveDialog } from '../../shared/adaptive/AdaptiveDialog'
import { UbinSemangat } from '../tiles/UbinSemangat'
import { UbinPewaktu } from '../tiles/UbinPewaktu'
import { UbinFokus } from '../UbinWaktuHidup'
import { UbinNapas } from '../tiles/UbinLanjutan'

export interface QuickToolsDialogProps {
  open: boolean
  onClose: () => void
}

/**
 * Apple Control Center-style popup for transient micro-utilities
 * (Timer, Focus, 2-Minute Breathing, and Optional Daily Prompts) so Home stays
 * focused on 3D Body + Health Brief without permanent dashboard clutter.
 */
export function QuickToolsDialog({ open, onClose }: QuickToolsDialogProps) {
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('panacea:quick-tools-modal', { detail: open }))
    return () => {
      window.dispatchEvent(new CustomEvent('panacea:quick-tools-modal', { detail: false }))
    }
  }, [open])

  if (!open) return null

  return (
    <AdaptiveDialog
      isOpen={open}
      onClose={onClose}
      title="Quick Tools"
      subtitle="Timer, focus, breathing & daily check-in"
      maxWidth="2xl"
      footer={(
        <button
          type="button"
          data-pmd-native="true"
          onClick={onClose}
          className="pmd-btn-secondary w-full rounded-xl px-4 py-2 text-sm font-semibold sm:w-auto"
        >
          Done
        </button>
      )}
    >
      <div
        className="rel-widget-rumah grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start"
        data-pmd-unclamped="true"
        data-pmd-liquid="off"
      >
        <div className="min-w-0 lg:col-span-5">
          <UbinSemangat />
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-7">
          <div className="pmd-surface-card p-3.5" style={{ borderRadius: '18px' }}>
            <UbinPewaktu />
          </div>
          <div className="pmd-surface-card p-3.5" style={{ borderRadius: '18px' }}>
            <UbinNapas />
          </div>
          <div className="pmd-surface-card p-3.5 sm:col-span-2" style={{ borderRadius: '18px' }}>
            <UbinFokus />
          </div>
        </div>
      </div>
    </AdaptiveDialog>
  )
}

export default QuickToolsDialog
