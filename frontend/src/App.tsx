import { Route, Routes } from 'react-router-dom';
import { PublicShell } from './components/layout/PublicShell';
import { Home } from './pages/Home';
import { Section } from './pages/Section';

export function App() {
  return <Routes>
    <Route element={<PublicShell />}>
      <Route index element={<Home />} />
      <Route path="espacios" element={<Section section="spaces" />} />
      <Route path="equipos" element={<Section section="equipment" />} />
      <Route path="account/reservations" element={<Section section="requests" />} />
      <Route path="login" element={<Section section="login" />} />
      <Route path="*" element={<Section section="missing" />} />
    </Route>
  </Routes>;
}
