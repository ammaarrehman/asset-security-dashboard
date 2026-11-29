import { Download, FileUp } from 'lucide-react'
import { useRef, useState } from 'react'
import { maxAssets } from '../../domain/assets'
import type { AssetInput } from '../../domain/assets'
import { importCsv, maxCsvBytes } from '../../domain/csv'
import { Modal } from '../../ui/Modal'

/** All or nothing: the file is validated in full and previewed before anything is added. */
export function CsvImport({ today, count, workspace, onClose, onImport }: {
  today: string; count: number; workspace?: boolean; onClose: () => void; onImport: (assets: AssetInput[]) => Promise<string | undefined>
}) {
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState<AssetInput[]>([])
  const [errors, setErrors] = useState<string[]>([])
  const version = useRef(0)
  const capacity = maxAssets - count
  const optionalTag = import.meta.env.VITE_APP_MODE === 'workspace' && workspace

  async function read(file: File | undefined) {
    const attempt = ++version.current
    setPreview([])
    setErrors([])
    setLoading(false)
    if (!file) return
    if (file.size > maxCsvBytes) {
      setErrors(['Choose a CSV file no larger than 3 MiB.'])
      return
    }
    setLoading(true)
    try {
      const csv = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      const result = importCsv(csv, today, optionalTag)
      if (attempt !== version.current) return
      setPreview(result.assets)
      setErrors(result.errors)
    } catch {
      if (attempt === version.current) setErrors(['The file could not be read. Save it as UTF-8 CSV and try again.'])
    } finally {
      if (attempt === version.current) setLoading(false)
    }
  }

  const tooMany = preview.length > capacity
  return <Modal title="Import CSV" description="Check the file before its devices are added. If any row is invalid, nothing is added." onClose={onClose}>
    <div className="modal-body" style={{ display: 'grid', gap: 'var(--space-4)' }}>
      <p className="muted">Use a UTF-8 CSV up to 3 MiB with the nine columns in the sample file.{optionalTag && ' You can add an asset_tag column.'} This inventory has room for {capacity.toLocaleString()} more {capacity === 1 ? 'device' : 'devices'}.</p>
      <a className="text-link" href={import.meta.env.BASE_URL + 'sample-assets.csv'} download style={{ display: 'inline-flex', gap: 'var(--space-1)', alignItems: 'center', width: 'fit-content' }}>
        <Download size={15} aria-hidden="true" /> Download sample CSV</a>
      <div className="field"><label htmlFor="csv-file">CSV file</label>
        <input className="input" id="csv-file" type="file" accept=".csv,text/csv" onChange={(event) => void read(event.target.files?.[0])} data-initial-focus />
      </div>
      {loading && <p role="status" className="muted">Checking the file…</p>}
      {!!errors.length && <div className="form-alert" role="alert"><strong>Import could not proceed</strong>
        <ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul>
      </div>}
      {tooMany && <p className="form-alert" role="alert">This file contains more devices than the inventory can hold.</p>}
      {!!preview.length && !tooMany && <div className="form-success" role="status">
        <strong>{preview.length} {preview.length === 1 ? 'device' : 'devices'} ready to import</strong>
        <p className="muted">{preview.slice(0, 4).map(({ name }) => name).join(', ')}{preview.length > 4 ? ` and ${preview.length - 4} more` : ''}</p>
      </div>}
    </div>
    <div className="modal-footer">
      <button className="button secondary" type="button" onClick={onClose}>Cancel</button>
      <button className="button primary" type="button" disabled={!preview.length || tooMany || loading}
        onClick={async () => { const error = await onImport(preview); if (error) setErrors([error]) }}>
        <FileUp size={16} aria-hidden="true" /> {preview.length ? `Import ${preview.length} ${preview.length === 1 ? 'device' : 'devices'}` : 'Import devices'}
      </button>
    </div>
  </Modal>
}
