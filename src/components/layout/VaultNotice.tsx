import { useEffect, useState } from 'react'
import { unattributedCount, VAULT_FULL_EVENT } from '../../domains/identity/accountVault'
import { tr } from '../../lib/i18n'
import { useStore } from '../../lib/store'

/** Kunci pribadi: ikut pindah bersama akun, jadi tiap akun menjawab untuk dirinya sendiri. */
const KEEP_HIDDEN_KEY = 'pmd_vault_keep_hidden_v1'
const count = () => { try { return localStorage.getItem(KEEP_HIDDEN_KEY) ? 0 : unattributedCount(localStorage) } catch { return 0 } }

/** Data lama tanpa pemilik jelas: tidak ditampilkan di akun mana pun sampai kepemilikannya dapat diverifikasi secara independen. */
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
        ? tr('Sign-in stopped because the previous account data could not be safely separated. Do not erase browser data; contact support.')
        : tr('Unattributed health and personal data remain preserved on this device. They are hidden pending supervised recovery; signing in cannot prove ownership.')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {full
          ? <button type="button" className={`${button} bg-white text-neutral-900`} onClick={() => setFull(false)}>{tr('Close')}</button>
          : <>
            <button type="button" className={`${button} border border-white/40`} onClick={() => { try { localStorage.setItem(KEEP_HIDDEN_KEY, '1') } catch { /* tampil lagi lain kali */ } setWaiting(0) }}>{tr('Keep it hidden')}</button>
          </>}
      </div>
    </div>
  )
}
