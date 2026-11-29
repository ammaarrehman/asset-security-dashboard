import { formatDate } from '../../domain/assets'
import type { Asset } from '../../domain/assets'
import type { FindingHistory } from '../../domain/findingHistory'
import { findingSources, recordFields } from '../../domain/insights'
import type { RecordKey } from '../../domain/insights'
import { evidenceSourceLabels } from '../../domain/provenance'
import type { DeviceProvenance } from '../../domain/provenance'
import type { Finding } from '../../domain/security'

type RecordedValues = Partial<Record<RecordKey, string | null>>

export function EvidenceProvenance({ label, fields, values, provenance, showActor, startOpen }: {
  label: string; fields: readonly RecordKey[]; values: RecordedValues; provenance?: DeviceProvenance; showActor: boolean; startOpen?: boolean
}) {
  return <details className="evidence-provenance" open={startOpen}>
    <summary>{label}</summary>
    {!fields.length && <p className="meta">Evidence source and verification are unknown.</p>}
    <ul className="evidence-provenance-list" role="list">
      {recordFields.filter(({ key }) => fields.includes(key)).map(({ key, label }) => {
        const value = values[key]
        const detail = provenance?.[key]
        return <li key={key}>
          <strong>{label} · {key === 'reviewed' ? formatDate(value ?? '') : value ?? 'Unknown'}</strong>
          <dl>
            <div><dt>Source</dt><dd>{detail ? evidenceSourceLabels[detail.source] : 'Unknown or legacy'}</dd></div>
            <div><dt>Verification</dt><dd>{detail && value && value !== 'Unknown' ? 'Unverified' : 'Unknown'}</dd></div>
            <div><dt>Recorded</dt><dd>{detail?.recordedAt
              ? <time dateTime={detail.recordedAt}>{formatDate(new Date(detail.recordedAt).toISOString().slice(0, 10))}</time> : 'Unknown'}</dd></div>
            {showActor && <div><dt>Recorded by</dt><dd>{detail?.recordedBy ?? 'Unknown'}</dd></div>}
            {key !== 'reviewed' && <div><dt>Observed</dt><dd>{detail?.observedOn
              ? <time dateTime={detail.observedOn}>{formatDate(detail.observedOn)}</time> : 'Unknown'}</dd></div>}
          </dl>
        </li>
      })}
    </ul>
  </details>
}

export function FindingProvenance({ asset, finding, history, showActor }: {
  asset?: Asset; finding?: Finding; history?: FindingHistory; showActor: boolean
}) {
  if (asset && finding) return <EvidenceProvenance label="Evidence provenance"
    fields={findingSources(asset, finding)} values={asset} provenance={asset.provenance} showActor={showActor} />
  if (!history) return null
  const values = history.recordedEvidence ?? {}
  return <EvidenceProvenance label="Historical evidence provenance" fields={recordFields.filter(({ key }) => key in values).map(({ key }) => key)}
    values={values} provenance={history.provenance} showActor={showActor} />
}
