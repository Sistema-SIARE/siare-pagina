import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { PublicShell } from './components/layout/PublicShell';
import { Home } from './pages/Home';
import { Section } from './pages/Section';
import { GuestRoute, ProtectedRoute } from './components/ProtectedRoute';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { LoadingBlock } from './components/ui/Feedback';
import type { AuthLink } from './services/auth-forms';

const Profile = lazy(() => import('./pages/account/Profile').then(m => ({default:m.Profile})));
const Login = lazy(() => import('./pages/Login').then((m) => ({ default: m.Login })));
const Register = lazy(() => import('./pages/Register').then((m) => ({ default: m.Register })));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword').then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => import('./pages/ResetPassword').then((m) => ({ default: m.ResetPassword })));

const Spaces = lazy(() => import('./pages/spaces/Spaces').then((m) => ({ default: m.Spaces })));
const SpaceDetail = lazy(() => import('./pages/spaces/SpaceDetail').then((m) => ({ default: m.SpaceDetail })));
const Equipment = lazy(() => import('./pages/equipment/Equipment').then((m) => ({ default: m.Equipment })));
const EquipmentDetail = lazy(() => import('./pages/equipment/EquipmentDetail').then((m) => ({ default: m.EquipmentDetail })));

const MyReservations = lazy(() => import('./pages/account/MyReservations').then((m) => ({ default: m.MyReservations })));
const MyReservationDetail = lazy(() => import('./pages/account/MyReservationDetail').then((m) => ({ default: m.MyReservationDetail })));
const MyLoans = lazy(() => import('./pages/account/MyLoans').then((m) => ({ default: m.MyLoans })));
const MyLoanDetail = lazy(() => import('./pages/account/MyLoanDetail').then((m) => ({ default: m.MyLoanDetail })));

const AgentDashboard = lazy(() => import('./pages/agent/AgentDashboard').then((m) => ({ default: m.AgentDashboard })));
const AgentReservations = lazy(() => import('./pages/agent/AgentReservations').then((m) => ({ default: m.AgentReservations })));
const AgentLoans = lazy(() => import('./pages/agent/AgentLoans').then((m) => ({ default: m.AgentLoans })));
const AgentInventory = lazy(() => import('./pages/agent/AgentInventory').then((m) => ({ default: m.AgentInventory })));

const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers').then((m) => ({ default: m.AdminUsers })));
const AdminResources = lazy(() => import('./pages/admin/AdminResources').then((m) => ({ default: m.AdminResources })));
const AdminReports = lazy(() => import('./pages/admin/AdminReports').then((m) => ({ default: m.AdminReports })));
const AdminAudit = lazy(() => import('./pages/admin/AdminAudit').then((m) => ({ default: m.AdminAudit })));

export function App({ authLink }: { authLink: AuthLink }) {
  return <ErrorBoundary>
    <Suspense fallback={<div className="page-detail-loading"><LoadingBlock label="Cargando vista…" /></div>}>
      <Routes>
        <Route element={<PublicShell />}>
          <Route index element={<Home />} />
          <Route path="espacios" element={<Spaces />} />
          <Route path="espacios/:id" element={<SpaceDetail />} />
          <Route path="equipos" element={<Equipment />} />
          <Route path="equipos/:id" element={<EquipmentDetail />} />
          <Route path="account" element={<ProtectedRoute />}>
            <Route index element={<Navigate to="reservations" replace />} />
            <Route path="profile" element={<Profile />} />
            <Route path="reservations" element={<MyReservations />} />
            <Route path="reservations/:id" element={<MyReservationDetail />} />
            <Route path="loans" element={<MyLoans />} />
            <Route path="loans/:id" element={<MyLoanDetail />} />
            <Route path="*" element={<Section section="missing" />} />
          </Route>
          <Route path="agente" element={<ProtectedRoute roles={['agente']} />}>
            <Route index element={<AgentDashboard />} />
            <Route path="resources" element={<AdminResources />} />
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
      </Routes>
    </Suspense>
  </ErrorBoundary>;
}
