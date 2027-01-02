import '@/styles.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from '@/App'
import { begin } from '@/host/start'

// Native vibrancy is used only for the sidebar; the main work surface stays solid.
document.documentElement.dataset.platform = window.connect.platform

begin()

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
