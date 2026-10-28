import { CaretDown } from '@phosphor-icons/react'
import type { ComponentProps } from 'react'
import { cx } from '../lib/cx'
import styles from './ui.module.css'

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={styles.track} onClick={() => onChange(!checked)}>
      <span className={styles.knob} />
    </button>
  )
}

export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <div className={styles.selectWrap}>
      <select className={cx(styles.field, styles.select, className)} {...props}>
        {children}
      </select>
      <CaretDown size={12} className={styles.caret} />
    </div>
  )
}

export function Squiggle({ width = 80, color = 'var(--accent-text)', animated = false }: { width?: number; color?: string; animated?: boolean }) {
  return (
    <svg viewBox="0 0 80 40" width={width} height={width / 2} aria-hidden="true" style={{ display: 'block', margin: '0 auto' }}>
      <path
        d="M4 20 Q14 4 24 20 T44 20 T64 20 T76 20"
        fill="none"
        stroke={color}
        strokeWidth={animated ? 2.2 : 2}
        strokeLinecap="round"
        strokeDasharray="5 5"
        style={animated ? { animation: 'vt-squiggle 2.4s ease-in-out infinite' } : undefined}
      />
    </svg>
  )
}

export function LogoMark() {
  return (
    <svg viewBox="0 0 34 34" width="34" height="34" aria-hidden="true">
      <circle cx="17" cy="17" r="15.25" fill="none" stroke="var(--accent)" strokeWidth="1.5" />
      <path
        d="M8 17 L10.5 17 L12 12 L14.5 22 L17 9 L19.5 24 L21.5 13 L23.5 17 L26 17"
        fill="none"
        stroke="var(--accent-text)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

