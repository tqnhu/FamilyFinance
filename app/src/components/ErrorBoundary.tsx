import { Component, type ErrorInfo, type ReactNode } from 'react'
import { reportError } from '../lib/errorReport'

type Props = { screen: () => string; fallback: (o: { reference: string; screen: string; reset: () => void }) => ReactNode; resetKey?: string; children: ReactNode }
type State = { error: unknown; reference: string; screen: string }

/** Catches a screen that throws while drawing, reports it quietly and shows a calm message instead of a blank page. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, reference: '', screen: '' }

  static getDerivedStateFromError(error: unknown): Partial<State> { return { error: error ?? new Error('Unknown error') } }

  componentDidCatch(error: unknown, _info: ErrorInfo) {
    const screen = this.props.screen()
    this.setState({ screen, reference: reportError(error, screen) })
  }

  componentDidUpdate(prev: Props) { if (this.state.error && prev.resetKey !== this.props.resetKey) this.reset() } // leaving the screen clears it

  reset = () => this.setState({ error: null, reference: '', screen: '' })

  render() {
    if (this.state.error === null) return this.props.children
    return this.props.fallback({ reference: this.state.reference, screen: this.state.screen, reset: this.reset })
  }
}
