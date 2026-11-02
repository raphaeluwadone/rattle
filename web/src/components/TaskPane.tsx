import { useNow } from '../hooks/useNow'
import { cx } from '../lib/cx'
import { buildGroups } from '../lib/grouping'
import type { TaskDraft } from '../lib/nlu'
import type { PrItem } from '../lib/prs'
import type { CalendarStatus } from '../data/calendar'
import type { AgendaEvent } from '../lib/agenda'
import { Agenda } from './Agenda'
import { PrGroup } from './PrGroup'
import type { GroupBy, Task, TaskPatch } from '../lib/types'
import { QuickAdd } from './QuickAdd'
import { TaskCard } from './TaskCard'
import styles from './TaskPane.module.css'
import { Squiggle, Switch } from './ui'
import ui from './ui.module.css'

const GROUP_OPTIONS: [GroupBy, string][] = [
  ['due', 'Due'],
  ['project', 'Project'],
  ['priority', 'Priority'],
  ['flat', 'Flat'],
]

interface Props {
  tasks: Task[]
  prs: PrItem[]
  calendarStatus: CalendarStatus | null
  events: AgendaEvent[]
  onTickPr: (pr: PrItem) => void
  loaded: boolean
  groupBy: GroupBy
  onGroupByChange: (g: GroupBy) => void
  showCompleted: boolean
  onShowCompletedChange: (v: boolean) => void
  onAdd: (draft: TaskDraft) => void
  onToggle: (task: Task) => void
  onDelete: (task: Task) => void
  onUpdate: (task: Task, patch: TaskPatch) => void
  onToggleSubtask: (task: Task, subId: string) => void
}

export function TaskPane(props: Props) {
  const { tasks, prs, loaded, groupBy, showCompleted } = props
  const now = useNow()
  const openCount = tasks.filter((t) => !t.done).length
  const groups = buildGroups(
    tasks.filter((t) => showCompleted || !t.done),
    groupBy,
    now,
  )

  return (
    <section className={styles.pane} aria-label="Your list">
      <div>
        <h1 className={styles.heading}>Your list</h1>
        <p className={styles.summary}>
          {openCount === 0 ? 'All clear.' : `${openCount} open task${openCount === 1 ? '' : 's'} across your list.`}
        </p>
      </div>

      <div className={styles.filters}>
        {GROUP_OPTIONS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={groupBy === value}
            className={cx(styles.filter, groupBy === value && styles.filterActive)}
            onClick={() => props.onGroupByChange(value)}
          >
            {label}
          </button>
        ))}
        <span className={styles.completed}>
          Show completed
          <Switch checked={showCompleted} onChange={props.onShowCompletedChange} label="Show completed" />
        </span>
      </div>

      <QuickAdd onAdd={props.onAdd} />

      <Agenda status={props.calendarStatus} events={props.events} now={now} />

      <PrGroup prs={prs} onTick={props.onTickPr} />

      {loaded && groups.length === 0 && prs.length === 0 && (
        <div className={styles.empty}>
          <Squiggle animated />
          <div className={styles.emptyTitle}>Nothing on your plate</div>
          <p className={styles.emptyCopy}>Tap the mic, or just type, and tell me what's up. I'll take it from here.</p>
        </div>
      )}

      {groups.map((group) => (
        <div key={group.label} className={styles.group}>
          <div className={cx(ui.sectionLabel, styles.groupLabel)}>
            {group.label} · {group.tasks.length}
          </div>
          {group.tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              now={now}
              onToggle={() => props.onToggle(task)}
              onDelete={() => props.onDelete(task)}
              onRename={(title) => props.onUpdate(task, { title })}
              onToggleSubtask={(subId) => props.onToggleSubtask(task, subId)}
            />
          ))}
        </div>
      ))}
    </section>
  )
}
