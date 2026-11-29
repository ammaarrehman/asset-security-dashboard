import { brand } from './brand'

export function BrandMark({ title }: { title?: string }) {
  const label = title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true }
  return <span className="brand-mark brand-interlock" {...label} />
}

export function BrandLockup({ caption }: { caption?: string }) {
  return <span className="brand-lockup">
    <BrandMark />
    <span className="brand-text">
      <span className="brand-name" aria-hidden="true">{brand.wordmark}</span>
      <span className="sr-only">{brand.name}</span>
      {caption && <span className="brand-caption">{caption}</span>}
    </span>
  </span>
}
