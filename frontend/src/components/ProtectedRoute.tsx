import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLE_HOME, type Role } from '../types/index';
import { loginDestination } from '../services/auth-forms';

function SessionStatus() {
  const { status, message, revalidate, logout } = useAuth();
  if (status === 'loading') return <section className="empty-panel" role="status" aria-live="polite">
    <h1>Verificando tu sesión</h1><p>Espera un momento para continuar.</p>
  </section>;
  return <section className="empty-panel" role="alert">
    <h1>No pudimos verificar tu sesión</h1><p>{message}</p>
    <div className="session-actions"><button type="button" className="button button-primary" onClick={() => { void revalidate(); }}>Volver a intentar</button>
      <button type="button" className="button button-secondary" onClick={() => { void logout(); }}>Salir de este navegador</button></div>
  </section>;
}

export interface ProtectedRouteProps { roles?: readonly Role[]; children?: ReactNode }

export function ProtectedRoute({ roles, children }: ProtectedRouteProps) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading' || status === 'error') return <SessionStatus />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={ROLE_HOME[user.role]} replace />;
  return children ?? <Outlet />;
}

export function GuestRoute({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading' || status === 'error') return <SessionStatus />;
  if (user) return <Navigate to={loginDestination(user, location.state)} replace />;
  return children;
}
