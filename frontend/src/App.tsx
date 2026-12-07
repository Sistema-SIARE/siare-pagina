import { Navigate, Route, Routes } from 'react-router-dom';
import { PublicShell } from './components/layout/PublicShell';
import { Home } from './pages/Home';
import { Section } from './pages/Section';
import { GuestRoute, ProtectedRoute } from './components/ProtectedRoute';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { ForgotPassword } from './pages/ForgotPassword';
import { ResetPassword } from './pages/ResetPassword';
import { Spaces } from './pages/spaces/Spaces';
import { SpaceDetail } from './pages/spaces/SpaceDetail';
import { MyReservations } from './pages/account/MyReservations';
import { MyReservationDetail } from './pages/account/MyReservationDetail';
import { Equipment } from './pages/equipment/Equipment';
import { EquipmentDetail } from './pages/equipment/EquipmentDetail';
import { MyLoans } from './pages/account/MyLoans';
import { MyLoanDetail } from './pages/account/MyLoanDetail';
import { AgentDashboard } from './pages/agent/AgentDashboard';
import { AgentReservations } from './pages/agent/AgentReservations';
import { AgentLoans } from './pages/agent/AgentLoans';
import { AgentInventory } from './pages/agent/AgentInventory';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminUsers } from './pages/admin/AdminUsers';
import { AdminResources } from './pages/admin/AdminResources';
import { AdminReports } from './pages/admin/AdminReports';
import { AdminAudit } from './pages/admin/AdminAudit';
import type { AuthLink } from './services/auth-forms';

export function App({ authLink }: { authLink: AuthLink }) {
  return <Routes>
    <Route element={<PublicShell />}>
      <Route index element={<Home />} />
      <Route path="espacios" element={<Spaces />} />
      <Route path="espacios/:id" element={<SpaceDetail />} />
      <Route path="equipos" element={<Equipment />} />
      <Route path="equipos/:id" element={<EquipmentDetail />} />
      <Route path="account" element={<ProtectedRoute />}>
        <Route index element={<Navigate to="reservations" replace />} />
        <Route path="reservations" element={<MyReservations />} />
        <Route path="reservations/:id" element={<MyReservationDetail />} />
        <Route path="loans" element={<MyLoans />} />
        <Route path="loans/:id" element={<MyLoanDetail />} />
        <Route path="*" element={<Section section="missing" />} />
      </Route>
      <Route path="agente" element={<ProtectedRoute roles={['agente']} />}>
        <Route index element={<AgentDashboard />} />
        <Route path="reservations" element={<AgentReservations />} />
        <Route path="loans" element={<AgentLoans />} />
        <Route path="inventory" element={<AgentInventory />} />
        <Route path="*" element={<Section section="missing" />} />
      </Route>
      <Route path="admin" element={<ProtectedRoute roles={['administrador']} />}>
        <Route index element={<AdminDashboard />} />
        <Route path="users" element={<AdminUsers />} />
        <Route path="resources" element={<AdminResources />} />
        <Route path="reports" element={<AdminReports />} />
        <Route path="audit" element={<AdminAudit />} />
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
