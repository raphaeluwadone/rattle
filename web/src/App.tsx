import { useEffect, useRef, useState } from 'react'
import { ChatPane } from './components/ChatPane'
import { Header } from './components/Header'
import { SettingsModal } from './components/SettingsModal'
import { TaskPane } from './components/TaskPane'
import { Toast } from './components/Toast'
import type { TaskRepository } from './data/taskRepository'
import { useAssistant } from './hooks/useAssistant'
import { useLatest } from './hooks/useLatest'
import { useAgenda } from './hooks/useAgenda'
import { usePullRequests } from './hooks/usePullRequests'
import { usePersistentState } from './hooks/usePersistentState'
import { useSpeechRecognition } from './hooks/useSpeechRecognition'
import { useSpeechSynthesis } from './hooks/useSpeechSynthesis'
import { useTasks } from './hooks/useTasks'
import { useToast } from './hooks/useToast'
import { addChange } from './lib/assistant'
import { cleanTranscript } from './lib/cleanup'
import {
  CLEARED,
  GREETING,
  NO_SPEECH,
  overdueGreeting,
  pick,
  SPEECH_ERRORS,
  VOICE_PREVIEW,
  WITTY_ADD,
} from './lib/copy'
import { isOverdue } from './lib/dates'
import type { TaskDraft } from './lib/nlu'
import type { GroupBy, Task, TaskPatch } from './lib/types'
import styles from './App.module.css'

const CALENDAR_RESULT: Record<string, string> = {
  connected: 'Google Calendar connected. Today’s schedule is at the top of your list.',
  cancelled: 'Calendar not connected. You cancelled on Google’s screen.',
  missing_scope: 'Calendar not connected. Rattle needs permission to read your calendar.',
  expired: 'That took too long. Try connecting the calendar again.',
  not_configured: 'Google isn’t set up on this server yet.',
  failed: 'Couldn’t connect Google Calendar. Try again.',
}

const INTERACTIVE = 'input, textarea, select, button, a[href], [contenteditable], [role="checkbox"], [role="button"], dialog'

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
  const pullRequests = usePullRequests(toast.show)
  const agenda = useAgenda()

  // Google sends the browser back here after the calendar consent screen.
  const showToast = toast.show
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const result = params.get('calendar')
    if (!result) return
    window.history.replaceState(null, '', window.location.pathname)
    showToast(CALENDAR_RESULT[result] ?? CALENDAR_RESULT.failed)
  }, [showToast])
  const assistant = useAssistant({
    tasks: store.tasks,
    context: { prs: pullRequests.prs, calendar: { status: agenda.status, events: agenda.events } },
    apply: store.apply,
    speak,
    notify: toast.show,
  })
  const speech = useSpeechRecognition({
    onFinal: (text) => {
      const clean = cleanTranscript(text)
      if (clean) assistant.handle(clean)
    },
    onError: (error) => assistant.say(SPEECH_ERRORS[error]),
  })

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

  const warnIfUnsupported = () => {
    if (!speech.supported && !speech.listening && !warnedNoSpeech.current) {
      warnedNoSpeech.current = true
      assistant.say(NO_SPEECH)
    }
  }
  const mic = {
    press: () => {
      warnIfUnsupported()
      speech.press()
    },
    release: speech.release,
    toggle: () => {
      warnIfUnsupported()
      speech.toggle()
    },
  }

  const micRef = useLatest(settingsOpen ? null : mic)
  useEffect(() => {
    // Space is push-to-talk unless it would type text or activate a focused control.
    const isTalkKey = (e: KeyboardEvent) =>
      e.code === 'Space' &&
      e.target instanceof Element &&
      (e.target.closest('[data-push-to-talk]') !== null || e.target.closest(INTERACTIVE) === null)
    const down = (e: KeyboardEvent) => {
      if (!micRef.current || !isTalkKey(e)) return
      e.preventDefault()
      if (!e.repeat) micRef.current.press()
    }
    const up = (e: KeyboardEvent) => {
      if (!micRef.current || !isTalkKey(e)) return
      e.preventDefault()
      micRef.current.release()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [micRef])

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
          prs={pullRequests.prs}
          calendarStatus={agenda.status}
          events={agenda.events}
          onTickPr={pullRequests.snooze}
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
          onMicPress={mic.press}
          onMicRelease={mic.release}
          onMicToggle={mic.toggle}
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
        onIntegrationsChange={() => {
          pullRequests.refresh()
          void agenda.refresh()
        }}
        email={email}
        onSignOut={onSignOut}
      />
    </div>
  )
}
