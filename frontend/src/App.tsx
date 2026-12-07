import { Route, Routes } from 'react-router-dom';
import { PublicShell } from './components/layout/PublicShell';
import { Home } from './pages/Home';
import { Section } from './pages/Section';
import { GuestRoute, ProtectedRoute } from './components/ProtectedRoute';

export function App() {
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
      <Route path="login" element={<GuestRoute><Section section="login" /></GuestRoute>} />
      <Route path="*" element={<Section section="missing" />} />
    </Route>
  </Routes>;
}
