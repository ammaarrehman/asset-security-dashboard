import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import type { Asset } from '../../domain/assets'
import { DeviceIcon } from '../../ui/Badges'
import './device-record.css'

export type RecordNavigation = {
  previous?: Pick<Asset, 'id' | 'name'>
  next?: Pick<Asset, 'id' | 'name'>
  onStep: (id: string) => void
}

export function DeviceRecordPage({ id, name, type, metadata, onBack, navigation, actions, overview, custody, work, history }: {
  id: string; name: string; type: Asset['type']; metadata: ReactNode; onBack: () => void
  navigation?: RecordNavigation; actions?: ReactNode; overview: ReactNode; custody?: ReactNode; work?: ReactNode; history: ReactNode
}) {
  const location = useLocation()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [id])
  const sections = [
    { id: 'overview', label: 'Overview', content: overview },
    ...(custody ? [{ id: 'custody', label: 'Custody', content: custody }] : []),
    ...(work ? [{ id: 'work', label: 'Work', content: work }] : []),
    { id: 'history', label: 'History', content: history },
  ]
  const search = new URLSearchParams(location.search)
  const selected = sections.find((section) => section.id === search.get('section')) ?? sections[0]
  return <article className="page device-record" data-device-record="">
    <div className="record-navigation">
      <button type="button" className="text-link record-back" onClick={onBack}><ArrowLeft size={15} aria-hidden="true" /> Back</button>
      {navigation && <div className="record-siblings" role="group" aria-label="Browse devices">
        <button type="button" className="button quiet compact" aria-label={navigation.previous ? `Previous device, ${navigation.previous.name}` : 'Previous device'}
          disabled={!navigation.previous} onClick={() => navigation.previous && navigation.onStep(navigation.previous.id)}>
          <ChevronLeft size={15} aria-hidden="true" /> Previous
        </button>
        <button type="button" className="button quiet compact" aria-label={navigation.next ? `Next device, ${navigation.next.name}` : 'Next device'}
          disabled={!navigation.next} onClick={() => navigation.next && navigation.onStep(navigation.next.id)}>
          Next <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>}
    </div>
    <header className="record-header">
      <div>
        <h1 tabIndex={-1} ref={heading}><DeviceIcon type={type} size={25} />{name}</h1>
        <p className="record-metadata">{metadata}</p>
      </div>
      {!!actions && <div className="page-actions record-actions">{actions}</div>}
    </header>
    <nav className="record-sections" aria-label="Device record sections">
      {sections.map(({ id: section, label }) => {
        const params = new URLSearchParams(location.search)
        if (section === 'overview') params.delete('section')
        else params.set('section', section)
        return <Link key={section} replace state={location.state} to={{ search: params.toString(), hash: location.hash }}
          aria-current={selected.id === section ? 'page' : undefined}>{label}</Link>
      })}
    </nav>
    {selected.content}
  </article>
}
