import { useSearchParams } from 'react-router-dom'
import { MedicalLibraryWorkbench } from '../../components/MedicalLibraryWorkbench'
import { StudyCommandCenter } from '../../components/StudyCommandCenter'
import { MedStudyHub as MedStudyHubBase } from './MedStudyHubBase'
import { Fold } from '../../shared/ui/Fold'

export function MedStudyHub() {
  const [params, setParams] = useSearchParams()
  const hasTopic = params.has('bagian')

  function runEvidenceQuery(query: string) {
    const next = new URLSearchParams(params)
    next.set('bagian', 'evidence')
    next.set('cari', query)
    setParams(next, { replace: true })
  }

  const topics = <MedStudyHubBase key={params.toString()} />

  return (
    <div className="space-y-4 pb-8">
      {hasTopic ? (
        <>
          {topics}
          <Fold label="Medical Library">
            <MedicalLibraryWorkbench onRun={runEvidenceQuery} />
          </Fold>
        </>
      ) : (
        <>
          <MedicalLibraryWorkbench onRun={runEvidenceQuery} />
          <Fold label="Topics">{topics}</Fold>
        </>
      )}
      <Fold label="Planner">
        <StudyCommandCenter />
      </Fold>
    </div>
  )
}

export default MedStudyHub
