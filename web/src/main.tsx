import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { createLocalTaskRepository } from './data/taskRepository'
import './index.css'

const repo = createLocalTaskRepository()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App repo={repo} />
  </StrictMode>,
)
