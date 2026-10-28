import { CalendarBlank, Check, Kanban, Trash } from '@phosphor-icons/react'
import { useState, type KeyboardEvent } from 'react'
import { categoryFor } from '../lib/categories'
import { dueLabel, isOverdue } from '../lib/dates'
import { titleCase } from '../lib/nlu'
import type { Task } from '../lib/types'
import styles from './TaskCard.module.css'
import { cx } from '../lib/cx'

interface Props {
  task: Task
  now: Date
  onToggle: () => void
  onDelete: () => void
  onRename: (title: string) => void
  onToggleSubtask: (subId: string) => void
}

export function TaskCard({ task, now, onToggle, onDelete, onRename, onToggleSubtask }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const overdue = isOverdue(task.due, task.done, now)
  const cat = categoryFor(task)

  const commit = () => {
    const value = draft?.trim()
    if (value && value !== task.title) onRename(value)
    setDraft(null)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') commit()
    if (e.key === 'Escape') setDraft(null)
  }

  return (
    <article className={cx(styles.card, overdue && styles.overdue, task.done && styles.done)}>
      <div className={styles.row}>
        <button
          type="button"
          role="checkbox"
          aria-checked={task.done}
          aria-label={`Mark "${task.title}" ${task.done ? 'not done' : 'done'}`}
          className={styles.check}
          onClick={onToggle}
        >
          {task.done && <Check size={12} weight="bold" className={styles.checkIcon} />}
        </button>

        <div className={styles.body}>
          {draft !== null ? (
            <input
              className={styles.editInput}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              onBlur={commit}
              aria-label="Task title"
              autoFocus
            />
          ) : (
            <div className={styles.titleRow} onDoubleClick={() => setDraft(task.title)} title="Double-click to edit">
              <span
                className={styles.badge}
                style={{
                  background: `color-mix(in oklch, ${cat.color} 38%, var(--card))`,
                  boxShadow: `0 0 0 1px ${cat.color} inset`,
                }}
                aria-hidden="true"
              >
                {cat.emoji}
              </span>
              <span className={styles.title}>{task.title}</span>
            </div>
          )}

          {(task.due || task.priority || task.project || task.jiraKey) && (
            <div className={styles.meta}>
              {task.due && (
                <span className={cx(styles.pill, styles.duePill)}>
                  <CalendarBlank />
                  {dueLabel(task.due, task.done, now)}
                </span>
              )}
              {task.priority && <span className={cx(styles.pill, styles[task.priority])}>{titleCase(task.priority)}</span>}
              {task.project && <span className={cx(styles.pill, styles.projectPill)}>{task.project}</span>}
              {task.jiraKey && (
                <span className={cx(styles.pill, styles.jiraPill)}>
                  <Kanban />
                  {task.jiraKey}
                </span>
              )}
            </div>
          )}

          {task.notes && <p className={styles.notes}>{task.notes}</p>}

          {task.subtasks.length > 0 && (
            <div className={styles.subtasks}>
              {task.subtasks.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  role="checkbox"
                  aria-checked={sub.done}
                  className={cx(styles.subtask, sub.done && styles.subDone)}
                  onClick={() => onToggleSubtask(sub.id)}
                >
                  <span className={styles.subBox}>{sub.done && <Check size={9} weight="bold" />}</span>
                  <span className={styles.subTitle}>{sub.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button type="button" aria-label={`Delete "${task.title}"`} className={styles.delete} onClick={onDelete}>
          <Trash size={15} />
        </button>
      </div>
    </article>
  )
}
