import { Link } from 'react-router-dom'
import { SimpleHome } from '../../domains/simple-mode'
import { tr } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { askDraftScope } from '../../shared/hooks/askPanaceaDraft'
import { useAskPanacea } from '../../shared/hooks/useAskPanacea'

/** Layar pertama orang awam beserta kotak tanyanya. Pertanyaan dikirim hanya setelah orang itu menekan kirim di halaman tanya. */
export function SimpleStart() {
  const { account, activePatient } = useStore()
  const ask = useAskPanacea(askDraftScope(account, activePatient?.id))
  return (
    <SimpleHome
      account={account}
      ask={ask.canTransfer ? (
        <form onSubmit={ask.submit} className="pmd-surface-card space-y-3 p-4" style={{ borderRadius: '20px' }}>
          <label className="block">
            <span className="mb-2 block text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>{tr('What do you feel?')}</span>
            <textarea
              rows={2}
              value={ask.value}
              onChange={(event) => ask.change(event.target.value)}
              placeholder={tr('For example: I have had a headache for two days')}
              className="w-full rounded-xl border bg-transparent p-3 text-base"
              style={{ borderColor: 'var(--separator)', color: 'var(--text-primary)' }}
            />
          </label>
          <button type="submit" data-pmd-native="true" className="min-h-[48px] w-full rounded-xl text-base font-bold" style={{ background: '#15803d', color: '#fff' }}>{tr('Ask Panacea')}</button>
          {ask.error && <p role="alert" className="m-0 text-sm text-rose-600">{tr('That did not work. Please try again.')}</p>}
        </form>
      ) : <Link to="/chatbot" className="pmd-btn-primary flex min-h-[48px] w-full items-center justify-center rounded-xl text-base font-bold">{tr('Ask Panacea')}</Link>}
    />
  )
}
