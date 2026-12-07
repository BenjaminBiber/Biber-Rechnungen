import { Component, type ErrorInfo, type ReactNode } from 'react'
import { KachelHuelle } from './KachelHuelle'

type Zustand = { fehler: boolean }

/**
 * Fehlergrenze je Kachel: Wirft eine Kachel beim Rendern (z. B. unerwartete Daten nach einem Update), zeigt nur sie
 * ihren Fehlerzustand; die übrigen Kacheln bleiben stehen. „Erneut versuchen“ rendert die Kachel neu.
 */
export class KachelFehlergrenze extends Component<{ titel: string; children: ReactNode }, Zustand> {
  state: Zustand = { fehler: false }

  static getDerivedStateFromError(): Zustand {
    return { fehler: true }
  }

  componentDidCatch(fehler: unknown, info: ErrorInfo) {
    console.error(`Kachel „${this.props.titel}“ konnte nicht angezeigt werden`, fehler, info.componentStack)
  }

  render() {
    if (!this.state.fehler) return this.props.children
    return (
      <KachelHuelle
        titel={this.props.titel}
        zustand="fehler"
        fehlerText="Diese Kachel konnte nicht angezeigt werden."
        onErneut={() => this.setState({ fehler: false })}
      />
    )
  }
}
