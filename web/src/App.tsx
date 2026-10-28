import { useEffect, useRef, useState } from 'react'
import { ChatPane } from './components/ChatPane'
import { Header } from './components/Header'
import { SettingsModal } from './components/SettingsModal'
import { TaskPane } from './components/TaskPane'
import { Toast } from './components/Toast'
import type { TaskRepository } from './data/taskRepository'
import { useAssistant } from './hooks/useAssistant'
import { usePersistentState } from './hooks/usePersistentState'
import { useSpeechRecognition } from './hooks/useSpeechRecognition'
import { useSpeechSynthesis } from './hooks/useSpeechSynthesis'
import { useTasks } from './hooks/useTasks'
import { useToast } from './hooks/useToast'
import { addChange } from './lib/assistant'
import { CLEARED, GREETING, NO_SPEECH, overdueGreeting, pick, VOICE_PREVIEW, WITTY_ADD } from './lib/copy'
import { isOverdue } from './lib/dates'
import type { TaskDraft } from './lib/nlu'
import type { GroupBy, Task, TaskPatch } from './lib/types'
import styles from './App.module.css'

interface Props {
  repo: TaskRepository
  email: string
  onSignOut: () => void
}

export default function App({ repo, email, onSignOut }: Props) {
  const [groupBy, setGroupBy] = usePersistentState<GroupBy>('rattle.groupBy', 'due')
  const [showCompleted, setShowCompleted] = usePersistentState('rattle.showCompleted', true)
  const [voiceReplies, setVoiceReplies] = usePersistentState('rattle.voiceReplies', true)
  const [nudges, setNudges] = usePersistentState('rattle.nudges', true)
  const [voiceURI, setVoiceURI] = usePersistentState('rattle.voiceURI', '')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const warnedNoSpeech = useRef(false)

  const { voices, speak } = useSpeechSynthesis(voiceReplies, voiceURI)
  const toast = useToast()
  const store = useTasks(repo, toast.show)
  const assistant = useAssistant({ tasks: store.tasks, apply: store.apply, speak, notify: toast.show })
  const speech = useSpeechRecognition(assistant.handle)

  const greeted = useRef(false)
  useEffect(() => {
    if (!store.loaded || greeted.current) return
    const overdue = store.tasks.filter((t) => isOverdue(t.due, t.done, new Date())).length
    const id = window.setTimeout(() => {
      greeted.current = true
      assistant.say(nudges && overdue > 0 ? overdueGreeting(overdue) : GREETING)
    }, 500)
    return () => window.clearTimeout(id)
  }, [store.loaded, store.tasks, nudges, assistant])

  const toggleMic = () => {
    if (!speech.supported && !speech.listening && !warnedNoSpeech.current) {
      warnedNoSpeech.current = true
      assistant.say(NO_SPEECH)
    }
    speech.toggle()
  }

  const quickAdd = (draft: TaskDraft) => {
    const change = addChange(draft)
    toast.show(change.toast, store.apply(change))
    assistant.say(pick(WITTY_ADD))
  }
  const toggleDone = (task: Task) =>
    toast.show(`${task.done ? 'Reopened' : 'Completed'}: ${task.title}`, store.update(task, { done: !task.done }))
  const remove = (task: Task) => toast.show(`Deleted: ${task.title}`, store.remove(task))
  const update = (task: Task, patch: TaskPatch) =>
    toast.show(patch.title ? `Renamed to: ${patch.title}` : `Updated: ${task.title}`, store.update(task, patch))
  const clearAll = () => {
    toast.show('Cleared all tasks', store.clear())
    assistant.say(CLEARED)
  }
  const undo = () => {
    toast.toast?.undo?.()
    toast.dismiss()
  }

  return (
    <div className={styles.app}>
      <Header openCount={store.tasks.filter((t) => !t.done).length} onOpenSettings={() => setSettingsOpen(true)} />
      <main className={styles.main}>
        <TaskPane
          tasks={store.tasks}
          loaded={store.loaded}
          groupBy={groupBy}
          onGroupByChange={setGroupBy}
          showCompleted={showCompleted}
          onShowCompletedChange={setShowCompleted}
          onAdd={quickAdd}
          onToggle={toggleDone}
          onDelete={remove}
          onUpdate={update}
          onToggleSubtask={store.toggleSubtask}
        />
        <ChatPane
          messages={assistant.messages}
          listening={speech.listening}
          interim={speech.interim}
          speechSupported={speech.supported}
          onToggleMic={toggleMic}
          onSend={assistant.handle}
        />
      </main>
      <Toast toast={toast.toast} onUndo={undo} />
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        voiceReplies={voiceReplies}
        onVoiceRepliesChange={setVoiceReplies}
        voices={voices}
        voiceURI={voiceURI}
        onVoiceChange={setVoiceURI}
        onPreviewVoice={() => speak(VOICE_PREVIEW, { force: true })}
        nudges={nudges}
        onNudgesChange={setNudges}
        onClearAll={clearAll}
        email={email}
        onSignOut={onSignOut}
      />
    </div>
  )
}
