import type { ReactNode } from 'react'

/** Short title, one sentence, at most one action. No illustration. */
export function EmptyState({ title, children, action, level = 2 }: { title: string; children: ReactNode; action?: ReactNode; level?: 2 | 3 }) {
  const Heading = level === 2 ? 'h2' : 'h3'
  return <div className="empty-state"><Heading>{title}</Heading><p>{children}</p>{action}</div>
}
