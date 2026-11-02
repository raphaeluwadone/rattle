import { ArrowSquareOut, GitPullRequest } from '@phosphor-icons/react'
import { cx } from '../lib/cx'
import { STATUS_LABEL, type PrItem } from '../lib/prs'
import styles from './PrGroup.module.css'
import ui from './ui.module.css'

export function PrGroup({ prs }: { prs: PrItem[] }) {
  if (prs.length === 0) return null
  const needsCount = prs.filter((p) => p.section === 'needs').length

  return (
    <div className={styles.group}>
      <div className={cx(ui.sectionLabel, styles.label)}>
        Pull requests · {needsCount ? `${needsCount} need${needsCount === 1 ? 's' : ''} you` : prs.length}
      </div>
      {prs.map((pr) => (
        <a
          key={pr.id}
          href={pr.url}
          target="_blank"
          rel="noreferrer noopener"
          className={cx(styles.card, pr.section === 'waiting' && styles.waiting, styles[pr.status])}
        >
          <GitPullRequest size={18} className={styles.icon} aria-hidden="true" />
          <div className={styles.body}>
            <div className={styles.title}>{pr.title}</div>
            <div className={styles.meta}>
              <span className={styles.status}>{STATUS_LABEL[pr.status]}</span>
              <span>
                {pr.repo}#{pr.number}
              </span>
              {pr.unreadCount > 0 && <span className={styles.unread}>{pr.unreadCount} new</span>}
            </div>
            {pr.reason && <p className={styles.reason}>{pr.reason}</p>}
          </div>
          <ArrowSquareOut size={15} className={styles.open} aria-label="Opens on GitHub" />
        </a>
      ))}
    </div>
  )
}
