import { GearSix } from '@phosphor-icons/react'
import styles from './Header.module.css'
import { LogoMark } from './ui'

export function Header({ openCount, onOpenSettings }: { openCount: number; onOpenSettings: () => void }) {
  return (
    <nav className={styles.nav}>
      <LogoMark />
      <div className={styles.brand}>
        <div className={styles.wordmark}>Rattle</div>
        <div className={styles.tagline}>Say it once. I'll remember.</div>
      </div>
      <div className={styles.right}>
        <span className={styles.status}>{openCount} open</span>
        <button type="button" aria-label="Settings" className={styles.settings} onClick={onOpenSettings}>
          <GearSix size={17} />
        </button>
      </div>
    </nav>
  )
}
