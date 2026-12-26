import { useEffect, useState } from 'react'
import { claimUnattributed, unattributedCount, VAULT_FULL_EVENT } from '../../domains/identity/accountVault'
import { tr } from '../../lib/i18n'
import { useStore } from '../../lib/store'

/** Kunci pribadi: ikut pindah bersama akun, jadi tiap akun menjawab untuk dirinya sendiri. */
const KEEP_HIDDEN_KEY = 'pmd_vault_keep_hidden_v1'
const count = () => { try { return localStorage.getItem(KEEP_HIDDEN_KEY) ? 0 : unattributedCount(localStorage) } catch { return 0 } }

/** Data lama tanpa pemilik jelas: tidak ditampilkan di akun mana pun sampai penggunanya sendiri menyatakan miliknya. */
export function VaultNotice() {
  const { account } = useStore()
  const [waiting, setWaiting] = useState(0)
  const [full, setFull] = useState(false)
  useEffect(() => { setWaiting(account ? count() : 0) }, [account?.id, account?.email]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = () => setFull(true)
    window.addEventListener(VAULT_FULL_EVENT, on)
    return () => window.removeEventListener(VAULT_FULL_EVENT, on)
  }, [])
  if (!full && !waiting) return null
  const button = 'min-h-11 rounded-full px-4 text-xs font-bold'
  return (
    <div role={full ? 'alert' : 'status'} data-vault-notice={full ? 'full' : 'unattributed'}
      className="fixed inset-x-4 bottom-24 z-[60] mx-auto max-w-md rounded-2xl border border-white/15 bg-neutral-900 p-4 text-sm text-white shadow-xl">
      <p>{full
        ? tr('Sign-in stopped: this browser is out of storage, so the previous account\'s data cannot be kept separate. Free some browser storage, then try again.')
        : tr('Health and personal data from before accounts were kept separate is on this device. We cannot tell whose it is, so it is hidden.')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {full
          ? <button type="button" className={`${button} bg-white text-neutral-900`} onClick={() => setFull(false)}>{tr('Close')}</button>
          : <>
            <button type="button" className={`${button} bg-white text-neutral-900`} onClick={() => { claimUnattributed(localStorage); window.location.reload() }}>{tr('It is mine, show it')}</button>
            <button type="button" className={`${button} border border-white/40`} onClick={() => { try { localStorage.setItem(KEEP_HIDDEN_KEY, '1') } catch { /* tampil lagi lain kali */ } setWaiting(0) }}>{tr('Keep it hidden')}</button>
          </>}
      </div>
    </div>
  )
}
