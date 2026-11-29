import { CircleAlert } from 'lucide-react'
import { useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { backupOptions, deviceTypes, emptyAsset, endpointOptions, fieldLimits, patchOptions, validateAsset } from '../../domain/assets'
import type { Member } from '../../domain/followUps'
import { staleWriteMessage } from '../../data/DataSource'
import { ChangeConflict, changedFields } from '../../ui/SharedStates'
import type { Asset, AssetErrors, AssetInput } from '../../domain/assets'
import { controls } from '../../domain/insights'

const selectFields = [
  { key: 'type', label: 'Device type', options: deviceTypes },
  { key: 'endpoint', label: 'Endpoint protection', options: endpointOptions },
  { key: 'patch', label: 'Patch status', options: patchOptions },
  { key: 'backup', label: 'Backup status', options: backupOptions },
] as const

/**
 * The device form. Validation is the shared validateAsset, the same rule CSV import and storage use.
 * Validates on submit, then on change for fields with an error; focus moves to the first invalid field.
 */
export function AssetForm({ initial, today, onSubmit, footer, bodyClass, footerClass, controlsOnly, assignment, workspace, fresh }: {
  initial?: AssetInput
  today: string
  fresh?: { previous: Asset; latest: Asset; discard: () => void }
  controlsOnly?: boolean
  workspace?: boolean
  assignment?: { value?: string | null; members: readonly Member[] }
  onSubmit: (asset: AssetInput, assignedTo?: string | null) => Promise<string | undefined>
  footer: ReactNode
  bodyClass: string
  footerClass: string
}) {
  const [draft, setDraft] = useState<AssetInput>(initial ?? emptyAsset)
  const [errors, setErrors] = useState<AssetErrors>({})
  const workspaceFields = import.meta.env.VITE_APP_MODE === 'workspace' && workspace
  const canDateObservation = workspaceFields && controls.some(({ key }) =>
    draft[key] !== 'Unknown' && draft[key] !== (initial ?? emptyAsset)[key])
  const [assignee, setAssignee] = useState(workspaceFields ? assignment?.value ?? '' : '')
  const pending = useRef(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const original = initial ?? emptyAsset
  const dirty = workspaceFields ? assignee !== (assignment?.value ?? '') ||
    (Object.keys(draft) as (keyof AssetInput)[]).some((key) => (draft[key] ?? '') !== (original[key] ?? '')) : undefined

  function change(field: keyof AssetInput, value: string) {
    setDraft({ ...draft, [field]: value })
    if (errors[field]) setErrors({ ...errors, [field]: undefined })
    setSaveError((error) => error === staleWriteMessage ? error : '')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const form = event.currentTarget
    const dateInput = form.elements.namedItem('reviewed')
    const reviewed = dateInput instanceof HTMLInputElement && dateInput.validity.badInput ? undefined : draft.reviewed
    const observedInput = form.elements.namedItem('observedOn')
    const observedOn = canDateObservation && observedInput instanceof HTMLInputElement
      ? observedInput.validity.badInput ? '' : draft.observedOn || undefined
      : undefined
    const result = validateAsset({ ...draft, reviewed, observedOn }, today)
    if (!result.asset) {
      const first = Array.from(form.elements).find((control) =>
        control instanceof HTMLElement && result.errors[control.getAttribute('name') as keyof AssetInput])
      setErrors(result.errors)
      if (first instanceof HTMLElement) requestAnimationFrame(() => first.focus())
      return
    }
    pending.current = true
    setSaving(true)
    try {
      setSaveError((await onSubmit(result.asset, workspaceFields && assignment ? assignee || null : undefined)) ?? '')
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  const controlLabels = { endpoint: 'Endpoint protection', patch: 'Patch status', backup: 'Backup status', reviewed: 'Review date', notes: 'Notes' }
  const conflictFields = controlsOnly ? controlLabels : { ...controlLabels, name: 'Device name', type: 'Device type',
    os: 'Operating system', owner: 'Owner or team', assetTag: 'Asset tag', assignedTo: 'Record keeper' }
  const attributes = (field: keyof AssetInput) => ({ id: `asset-${field}`, name: field, 'aria-invalid': !!errors[field],
    'aria-describedby': errors[field] ? `asset-${field}-error` : undefined })
  const errorFor = (field: keyof AssetInput) => errors[field] &&
    <span id={`asset-${field}-error`} className="field-error"><CircleAlert size={14} aria-hidden="true" />{errors[field]}</span>

  const text = (field: 'name' | 'os' | 'owner' | 'assetTag', label: string, placeholder: string, full = false) =>
    <div className={full ? 'field full' : 'field'}>
      <label htmlFor={`asset-${field}`}>{label}</label>
      <input className="input" {...attributes(field)} value={draft[field] ?? ''} required={field === 'name'}
        data-initial-focus={field === 'name' ? '' : undefined} maxLength={fieldLimits[field]} placeholder={placeholder}
        onChange={(event) => change(field, event.target.value)} />
      {errorFor(field)}
    </div>

  const select = ({ key, label, options }: typeof selectFields[number]) => <div className="field" key={key}>
    <label htmlFor={`asset-${key}`}>{label}</label>
    <select className="select" data-initial-focus={controlsOnly && key === 'endpoint' ? '' : undefined} {...attributes(key)} value={draft[key]} onChange={(event) => change(key, event.target.value)}>
      {options.map((option) => <option key={option}>{option}</option>)}
    </select>
    {errorFor(key)}
  </div>

  return <form aria-busy={saving} data-workspace-draft={dirty} noValidate onSubmit={(event) => void submit(event)} className="asset-form">
    <div className={bodyClass}>
      {!controlsOnly && <fieldset className="form-section"><legend>Device</legend><div className="form-grid">
        {text('name', 'Device name (required)', 'For example, Outreach Laptop 01', true)}
        {select(selectFields[0])}
        {workspaceFields && text('assetTag', 'Asset tag (optional)', 'For example, WB-014')}
        {text('os', 'Operating system', 'For example, Windows 11')}
        {text('owner', 'Owner or team', 'For example, Outreach', !workspaceFields)}
        {workspaceFields && assignment && <label className="field">Record keeper
          <select className="select" value={assignee} onChange={(event) => setAssignee(event.target.value)}>
            <option value="">Unassigned</option>
            {assignment.members.map(({ id, displayName }) => <option key={id} value={id}>{displayName}</option>)}
          </select>
        </label>}
      </div></fieldset>}
      <fieldset className="form-section"><legend>Recorded controls</legend>
        <p className="field-help">{workspaceFields ? 'Record the control information available to you. Leave unknown values as Unknown.' :
          'Record what someone has checked. Leave a control as Unknown until it is verified.'}</p>
        <div className="form-grid three" style={{ marginTop: 'var(--space-2)' }}>{selectFields.slice(1).map(select)}</div>
        {canDateObservation && <div className="field evidence-observation">
          <label htmlFor="asset-observedOn">Control observation date (optional)</label>
          <input className="input" {...attributes('observedOn')} aria-describedby={errors.observedOn ? 'asset-observedOn-help asset-observedOn-error' : 'asset-observedOn-help'}
            type="date" min="0001-01-01" max={today} value={draft.observedOn ?? ''} onChange={(event) => change('observedOn', event.target.value)} />
          <span id="asset-observedOn-help" className="field-help">Applies to the known control values changed in this save.</span>
          {errorFor('observedOn')}
        </div>}
      </fieldset>
      <fieldset className="form-section"><legend>Review</legend><div className="form-grid">
        <div className="field"><label htmlFor="asset-reviewed">Last reviewed</label>
          <input className="input" {...attributes('reviewed')} type="date" min="0001-01-01" max={today}
            value={draft.reviewed} onChange={(event) => change('reviewed', event.target.value)} />
          {errorFor('reviewed')}
        </div>
        <div className="field full"><label htmlFor="asset-notes">Notes</label>
          <textarea className="textarea" {...attributes('notes')} value={draft.notes} rows={3} maxLength={fieldLimits.notes}
            onChange={(event) => change('notes', event.target.value)} />
          {errorFor('notes')}
        </div>
      </div></fieldset>
      {saveError === staleWriteMessage && fresh ? <ChangeConflict
        fields={changedFields(fresh.previous, fresh.latest, conflictFields)} at={fresh.latest.updatedAt} discard={fresh.discard} /> : saveError && <p className="field-error" role="alert" style={{ marginTop: 'var(--space-3)' }}><CircleAlert size={14} aria-hidden="true" />{saveError}</p>}
    </div>
    <div className={footerClass}>{footer}</div>
  </form>
}
