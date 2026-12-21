import { useSearchParams, Link } from 'react-router-dom'
import { VisualConsultation } from './VisualConsultation'
import { KnowledgeBridgeWorkbench } from '../../components/KnowledgeBridgeWorkbench'
import { KnowledgeBridge as KnowledgeBridgeBase } from './KnowledgeBridgeBase'

export function KnowledgeBridge() {
  const [params] = useSearchParams()
  if (params.get('session') === 'koroner') {
    return (
      <>
        <Link className="inline-block py-3 underline" to="/knowledge-bridge">Kembali ke Knowledge Bridge</Link>
        <VisualConsultation />
      </>
    )
  }
  return (
    <div className="space-y-5 pb-8">
      <Link className="block rounded-xl bg-slate-950 p-4 font-bold text-teal-200" to="/knowledge-bridge?session=koroner">
        Konsultasi visual · Jantung koroner →
      </Link>
      <KnowledgeBridgeWorkbench />
      <KnowledgeBridgeBase />
    </div>
  )
}

export default KnowledgeBridge
