import type { ToastState } from '../hooks/useToast'
import styles from './Toast.module.css'

export function Toast({ toast, onUndo }: { toast: ToastState | null; onUndo: () => void }) {
  return (
    <div className={styles.region} role="status" aria-live="polite">
      {toast && (
        <div key={toast.id} className={styles.toast}>
          <span className={styles.text}>{toast.text}</span>
          {toast.undo && (
            <button type="button" className={styles.undo} onClick={onUndo}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  )
}
