import { formatDate } from '../../domain/assets'
import { followUpHint, followUpLabels, isOverdue } from '../../domain/followUps'
import type { FollowUp, Member } from '../../domain/followUps'
import type { Finding } from '../../domain/security'

export function FollowUpState({ task }: { task: Pick<FollowUp, 'status'> }) {
  return <span className="task-state" data-status={task.status}>{followUpLabels[task.status]}</span>
}

export function FollowUpSummary({ task, members, today, finding, assigneeLabel = 'Assigned to' }: {
  task: FollowUp; members: readonly Member[]; today: string; finding?: Finding; assigneeLabel?: string
}) {
  const assignee = members.find(({ id }) => id === task.assignedTo)
  const overdue = isOverdue(task, today)
  const hint = followUpHint(task, finding)
  return <>
    <dl className="task-details">
      <div><dt>Task status</dt><dd><FollowUpState task={task} /></dd></div>
      <div><dt>{assigneeLabel}</dt><dd>{assignee?.displayName ?? 'Unassigned'}</dd></div>
      <div><dt>Due date</dt><dd className={overdue ? 'task-overdue' : undefined}>
        {task.dueOn ? <>{overdue && 'Overdue · '}<time dateTime={task.dueOn}>{formatDate(task.dueOn)}</time></> : 'No due date'}
      </dd></div>
    </dl>
    {task.note && <p className="notes">{task.note}</p>}
    {hint && <p className="task-hint">{hint}</p>}
  </>
}
