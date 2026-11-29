import { Component } from 'react'
import { LoadFailure } from '../ui/SharedStates'
import type { ErrorInfo, ReactNode } from 'react'

type State = { failed: boolean }

/** Keeps a rendering error from blanking the page. Records are never changed by a rendering error. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Logged for the developer console only. Never includes record contents.
    console.error('Rendering error', error.name, info.componentStack?.split('\n')[1]?.trim())
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <main className="error-page" id="main-content">
      <LoadFailure title="Something went wrong" message="This page could not be displayed." action="Reload page" retry={() => window.location.reload()} />
    </main>
  }
}
