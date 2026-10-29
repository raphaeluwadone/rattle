import { SlidersHorizontal } from '@phosphor-icons/react'
import { useState } from 'react'
import { CATEGORY_MAP } from '../lib/categories'
import { parseTaskDraft, stripPunct, titleCase, type TaskDraft } from '../lib/nlu'
import type { Priority } from '../lib/types'
import styles from './QuickAdd.module.css'
import { cx } from '../lib/cx'
import { Select } from './ui'
import ui from './ui.module.css'

export function QuickAdd({ onAdd }: { onAdd: (draft: TaskDraft) => void }) {
  const [title, setTitle] = useState('')
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [due, setDue] = useState('')
  const [priority, setPriority] = useState<Priority | ''>('')
  const [project, setProject] = useState('')

  const submit = () => {
    const value = title.trim()
    if (!value) return
    const explicit = advancedOpen && (due || priority || project.trim())
    onAdd(
      explicit
        ? {
            title: titleCase(stripPunct(value)),
            due: due || null,
            priority: priority || null,
            project: project.trim() ? titleCase(project.trim()) : null,
            steps: [],
          }
        : parseTaskDraft(value, new Date(), { keepLeadIn: true }),
    )
    setTitle('')
    setDue('')
    setPriority('')
    setProject('')
  }

  return (
    <div className={styles.box}>
      <div className={styles.row}>
        <input
          className={styles.input}
          placeholder="Quick add a task…"
          aria-label="Quick add a task"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <button
          type="button"
          aria-label="More options"
          aria-expanded={advancedOpen}
          className={cx(styles.more, advancedOpen && styles.moreOpen)}
          onClick={() => setAdvancedOpen((o) => !o)}
        >
          <SlidersHorizontal size={17} />
        </button>
        <button type="button" className={cx(ui.ghostButton, styles.add)} onClick={submit}>
          Add
        </button>
      </div>

      {advancedOpen && (
        <div className={styles.advanced}>
          <label>
            <div className={styles.label}>Due date</div>
            <input type="date" className={ui.field} value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
          <label>
            <div className={styles.label}>Priority</div>
            <Select value={priority} onChange={(e) => setPriority(e.target.value as Priority | '')}>
              <option value="">None</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </Select>
          </label>
          <div>
            <label>
              <div className={styles.label}>Project</div>
              <input className={ui.field} placeholder="e.g. Work" value={project} onChange={(e) => setProject(e.target.value)} />
            </label>
            <div className={styles.legend}>
              {Object.entries(CATEGORY_MAP).map(([name, cat]) => (
                <button key={name} type="button" className={styles.legendPill} onClick={() => setProject(name)}>
                  {cat.emoji} {name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
