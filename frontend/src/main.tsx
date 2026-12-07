import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider } from './context/AuthContext';
import { App } from './App';
import './styles/index.css';
import { consumeAuthLink, type AuthLink } from './services/auth-forms';

// Leer y borrar credenciales antes de montar el router.
const initialAuthLink = consumeAuthLink(window.location.href);
if (initialAuthLink.cleanUrl) window.history.replaceState(window.history.state, '', initialAuthLink.cleanUrl);

/** Un enlace de correo puede llegar con la pestaña de acceso ya abierta. */
function Root() {
  const [authLink, setAuthLink] = useState<AuthLink>(initialAuthLink);
  useEffect(() => {
    const onHashChange = () => {
      const next = consumeAuthLink(window.location.href);
      if (!next.cleanUrl) return;
      window.history.replaceState(window.history.state, '', next.cleanUrl);
      setAuthLink(next);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  return <App authLink={authLink} />;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider><Root /></AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  </React.StrictMode>,
);
