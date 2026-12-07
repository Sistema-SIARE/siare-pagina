import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Evita imprimir detalles internos en consola del navegador en producción.
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return <section className="empty-panel" role="alert">
      <div className="empty-icon"><AlertTriangle size={32} aria-hidden="true" /></div>
      <h2>Ocurrió un error al mostrar esta vista</h2>
      <p>Recarga la página o vuelve al inicio para continuar.</p>
      <div className="session-actions">
        <button type="button" className="button button-primary" onClick={() => window.location.assign('/')}>Ir al inicio</button>
        <button type="button" className="button button-secondary" onClick={() => window.location.reload()}>Recargar</button>
      </div>
    </section>;
  }
}

