export type Priority = 'high' | 'medium' | 'low'

export interface Subtask {
  id: string
  title: string
  done: boolean
}

export interface Task {
  id: string
  title: string
  done: boolean
  /** Local calendar date, `YYYY-MM-DD`. */
  due: string | null
  priority: Priority | null
  project: string | null
  notes: string
  subtasks: Subtask[]
  jiraKey?: string
  createdAt: string
}

export type TaskPatch = Partial<Omit<Task, 'id' | 'createdAt'>>

export type GroupBy = 'due' | 'project' | 'priority' | 'flat'

export interface Message {
  id: string
  role: 'user' | 'assistant'
  text: string
}
