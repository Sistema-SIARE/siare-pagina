import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { AuthSession, type AuthSnapshot } from '../services/auth.js';
import { api } from '../services/api.js';

const session = new AuthSession(api);
if (import.meta.hot) import.meta.hot.dispose(() => { session.dispose(); });
type AuthValue = AuthSnapshot & Pick<AuthSession, 'login' | 'logout' | 'revalidate' | 'clearSession'>;
const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  useEffect(() => {
    void session.start();
    const verify = () => {
      if (document.visibilityState === 'visible' && session.getSnapshot().status !== 'anonymous') void session.revalidate();
    };
    window.addEventListener('focus', verify);
    document.addEventListener('visibilitychange', verify);
    return () => {
      session.stop();
      window.removeEventListener('focus', verify);
      document.removeEventListener('visibilitychange', verify);
    };
  }, []);
  return <AuthContext.Provider value={{ ...snapshot, login: session.login, logout: session.logout, revalidate: session.revalidate, clearSession: session.clearSession }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth requiere AuthProvider.');
  return context;
}
