import { Route, Routes } from 'react-router-dom';
import { PublicShell } from './components/layout/PublicShell';
import { Home } from './pages/Home';
import { Section } from './pages/Section';
import { GuestRoute, ProtectedRoute } from './components/ProtectedRoute';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { ForgotPassword } from './pages/ForgotPassword';
import { ResetPassword } from './pages/ResetPassword';
import type { AuthLink } from './services/auth-forms';

export function App({ authLink }: { authLink: AuthLink }) {
  return <Routes>
    <Route element={<PublicShell />}>
      <Route index element={<Home />} />
      <Route path="espacios" element={<Section section="spaces" />} />
      <Route path="equipos" element={<Section section="equipment" />} />
      <Route path="account" element={<ProtectedRoute />}>
        <Route path="reservations" element={<Section section="requests" />} />
        <Route path="*" element={<Section section="missing" />} />
      </Route>
      <Route path="agente" element={<ProtectedRoute roles={['agente']} />}>
        <Route index element={<Section section="agent" />} />
        <Route path="*" element={<Section section="missing" />} />
      </Route>
      <Route path="admin" element={<ProtectedRoute roles={['administrador']} />}>
        <Route index element={<Section section="admin" />} />
        <Route path="*" element={<Section section="missing" />} />
      </Route>
      <Route path="login" element={<GuestRoute><Login feedback={authLink.feedback} /></GuestRoute>} />
      <Route path="register" element={<GuestRoute><Register /></GuestRoute>} />
      <Route path="forgot-password" element={<ForgotPassword />} />
      <Route path="reset-password" element={<ResetPassword key={`${authLink.feedback ?? 'none'}:${authLink.recovery?.access_token ?? 'none'}`} link={authLink} />} />
      <Route path="*" element={<Section section="missing" />} />
    </Route>
  </Routes>;
}
