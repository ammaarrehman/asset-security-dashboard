import { start as startDemo } from './app/modes/demo'
import './styles/index.css'

const root = document.getElementById('root')!

// VITE_APP_MODE is replaced at build time, so the demo build drops the workspace import entirely.
if (import.meta.env.VITE_APP_MODE === 'workspace') {
  void import('./app/modes/workspace').then(({ start }) => start(root))
} else {
  void startDemo(root).catch(() => { root.textContent = 'The demo could not start. Reload the page to try again.' })
}
