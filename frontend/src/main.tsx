import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoanCartProvider, useLoanCart } from './context/LoanCartContext';
import { App } from './App';
import 'react-day-picker/style.css';
import './styles/index.css';
import { consumeAuthLink, type AuthLink } from './services/auth-forms';
import { ApiError } from './services/api';
import { reservationKeys } from './hooks/useReservations';
import { loanKeys } from './hooks/useLoans';
import { agentKeys } from './hooks/useAgent';
import { adminKeys } from './hooks/useAdmin';

// Leer y borrar credenciales antes de montar el router.
const initialAuthLink = consumeAuthLink(window.location.href);
if (initialAuthLink.cleanUrl) window.history.replaceState(window.history.state, '', initialAuthLink.cleanUrl);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => count < 1 &&
        (!(error instanceof ApiError) || error.status === 0 || error.status >= 500),
    },
  },
});

/** Un enlace de correo puede llegar con la pestaña de acceso ya abierta. */
function Root() {
  const [authLink, setAuthLink] = useState<AuthLink>(initialAuthLink);
  const { user } = useAuth();
  const client = useQueryClient();
  const cart = useLoanCart();
  useEffect(() => {
    client.removeQueries({ queryKey: reservationKeys.all });
    client.removeQueries({ queryKey: loanKeys.all });
    client.removeQueries({ queryKey: agentKeys.all });
    client.removeQueries({ queryKey: adminKeys.all });
    client.removeQueries({ queryKey: ['account-profile'] });
    cart.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, client]);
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
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider><LoanCartProvider><Root /></LoanCartProvider></AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ThemeProvider>
  </React.StrictMode>,
);
