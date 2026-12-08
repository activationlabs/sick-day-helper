import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { installErrorTracking } from './lib/analytics.ts'

installErrorTracking()

// Offline support (production only; sandboxed previews refuse service workers, which is fine).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {})
}

// Light/dark: a host-set data-theme ("light" | "dark") wins, otherwise follow the device.
const root = document.documentElement
const dark = window.matchMedia('(prefers-color-scheme: dark)')
const applyTheme = () => {
  const forced = root.dataset.theme
  root.classList.toggle('dark', forced ? forced === 'dark' : dark.matches)
}
applyTheme()
dark.addEventListener('change', applyTheme)
new MutationObserver(applyTheme).observe(root, { attributes: true, attributeFilter: ['data-theme'] })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
