import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { formatDate } from '../../domain/assets'
import type { ArchivedDevice } from '../../domain/assets'
import type { FindingHistory } from '../../domain/findingHistory'
import { categoryLabel } from '../../domain/followUps'
import { FindingProvenance } from './EvidenceProvenance'
import { DeviceRecordPage } from './DeviceRecordPage'

export function ArchivedRecord({ device, history, findings, showActor, work, onBack }: {
  device: ArchivedDevice; history: ReactNode; findings: FindingHistory[]; showActor: boolean; work: boolean; onBack: () => void
}) {
  return <DeviceRecordPage id={device.id} name={device.name} type={device.type}
    metadata={`Archived ${formatDate(device.archivedAt.slice(0, 10))} · ${device.type}`}
    onBack={onBack} history={history} overview={<section className="detail-section record-work">
      <h2>Archived record</h2>
      <p className="muted">The device reference and the recorded history are retained.</p>
      {findings.length > 0 && <ul className="detail-findings" role="list">{findings.map((entry) => <li key={entry.category} className="detail-finding">
        <h3>{categoryLabel(entry.category)}</h3><FindingProvenance history={entry} showActor={showActor} />
      </li>)}</ul>}
    </section>}
    work={work && <section className="detail-section record-work"><h2>Linked work</h2>
      <Link className="text-link" to={`/work?device=${encodeURIComponent(device.id)}&view=all`}>View work for this archived device</Link>
    </section>} />
}
