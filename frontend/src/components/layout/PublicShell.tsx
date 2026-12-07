import { useEffect, useRef, type KeyboardEvent } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { BarChart3, Building2, CalendarDays, CircleHelp, FileText, Home, LogIn, LogOut, Menu, Monitor, Moon, Package, Settings2, ShieldCheck, Sun, Users, Wrench, X } from 'lucide-react';
import clsx from 'clsx';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { ROLE_LABEL, USER_TYPE_LABEL } from '../../types/index';

const navigation = [
  { to: '/', label: 'Inicio', icon: Home },
  { to: '/espacios', label: 'Espacios', icon: Building2 },
  { to: '/equipos', label: 'Equipos', icon: Monitor },
];

function keepMenuFocus(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab') return;
  const controls = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([disabled])');
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault(); last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault(); first?.focus();
  }
}

function Navigation({ close, navLabel = 'Navegación principal' }: { close?: () => void; navLabel?: string }) {
  const { user, logout } = useAuth();
  const area = user?.role === 'agente' ? { to: '/agente', label: 'Panel de área', icon: ShieldCheck }
    : user?.role === 'administrador' ? { to: '/admin', label: 'Administración', icon: Settings2 } : null;
  return <>
    <Link to="/" className="brand" onClick={close} aria-label="SIARE, inicio">
      SIARE<span>Recursos y espacios</span>
    </Link>
    <div className="campus-label"><Building2 size={20} aria-hidden="true" /><span>Campus universitario<small>Comunidad institucional</small></span></div>
    <nav aria-label={navLabel}>
      <p className="nav-label">Explorar</p>
      {navigation.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'}
        className={({ isActive }) => clsx('nav-link', isActive && 'active')} onClick={close}>
        <Icon size={20} aria-hidden="true" />{label}
      </NavLink>)}
      <NavLink to="/account/profile" className="nav-link" onClick={close}><Users size={20} />Mi perfil</NavLink>
      <p className="nav-label account-nav">Mi actividad</p>
      <NavLink to="/account/reservations" className={({ isActive }) => clsx('nav-link', isActive && 'active')} onClick={close}>
        <CalendarDays size={20} aria-hidden="true" />Mis reservas
      </NavLink>
      <NavLink to="/account/loans" className={({ isActive }) => clsx('nav-link', isActive && 'active')} onClick={close}>
        <Package size={20} aria-hidden="true" />Mis préstamos
      </NavLink>
      {area && <>
        <NavLink to={area.to} end className={({ isActive }) => clsx('nav-link', isActive && 'active')} onClick={close}>
          <area.icon size={20} aria-hidden="true" />{area.label}
        </NavLink>
        {user?.role === 'agente' && <>
          {user.can_manage_catalog && <NavLink to="/agente/resources" className="nav-link" onClick={close}><Building2 size={20} />Espacios, equipos y categorías</NavLink>}
          <NavLink to="/agente/reservations" className={({ isActive }) => clsx('nav-link', isActive && 'active')} onClick={close}>
            <CalendarDays size={20} aria-hidden="true" />Reservas de área
          </NavLink>
          <NavLink to="/agente/loans" className={({ isActive }) => clsx('nav-link', isActive && 'active')} onClick={close}>
            <Package size={20} aria-hidden="true" />Préstamos de área
          </NavLink>
          <NavLink to="/agente/inventory" className={({ isActive }) => clsx('nav-link', isActive && 'active')} onClick={close}>
            <Wrench size={20} aria-hidden="true" />Inventario
          </NavLink>
        </>}
        {user?.role === 'administrador' && <>
          <NavLink to="/admin/users" className={({ isActive }) => clsx('nav-link', isActive && 'active')} onClick={close}>
            <Users size={20} aria-hidden="true" />Usuarios
          </NavLink>
          <NavLink to="/admin/resources" className={({ isActive }) => clsx('nav-link', isActive && 'active')} onClick={close}>
            <Building2 size={20} aria-hidden="true" />Recursos y categorías
          </NavLink>
          <NavLink to="/admin/reports" className={({ isActive }) => clsx('nav-link', isActive && 'active')} onClick={close}>
            <BarChart3 size={20} aria-hidden="true" />Reportes
          </NavLink>
          <NavLink to="/admin/audit" className={({ isActive }) => clsx('nav-link', isActive && 'active')} onClick={close}>
            <FileText size={20} aria-hidden="true" />Auditoría
          </NavLink>
        </>}
      </>}
    </nav>
    <div className="sidebar-footer">
      <div className="sidebar-help"><CircleHelp size={20} aria-hidden="true" /><p>¿Necesitas ayuda?<span>Acércate al encargado de tu área.</span></p></div>
      {user ? <>
        <div className="session-profile"><span className="session-email" title={user.email}>{user.email}</span>
          <span>{ROLE_LABEL[user.role]} · {USER_TYPE_LABEL[user.tipo_usuario]}</span></div>
        <button type="button" className="button button-secondary sidebar-login" onClick={() => { close?.(); void logout(); }}><LogOut size={18} aria-hidden="true" />Cerrar sesión</button>
      </> : <Link to="/login" className="button button-secondary sidebar-login" onClick={close}><LogIn size={18} aria-hidden="true" />Acceso institucional</Link>}
    </div>
  </>;
}

export function PublicShell() {
  const { theme, toggleTheme } = useTheme();
  const { user, status, message, logout } = useAuth();
  const location = useLocation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const previousPath = useRef(location.pathname);
  const closeMenu = () => dialogRef.current?.close();
  const currentPage = location.pathname === '/' ? 'Inicio'
    : location.pathname === '/espacios' ? 'Espacios'
    : location.pathname.startsWith('/espacios/') ? 'Detalle del espacio'
    : location.pathname === '/equipos' ? 'Equipos'
    : location.pathname.startsWith('/equipos/') ? 'Detalle del equipo'
    : location.pathname === '/account/reservations' ? 'Mis reservas'
    : location.pathname.startsWith('/account/reservations/') ? 'Detalle de reserva'
    : location.pathname === '/account/loans' ? 'Mis préstamos'
    : location.pathname.startsWith('/account/loans/') ? 'Detalle de préstamo'
    : location.pathname === '/agente' ? 'Panel de área'
    : location.pathname === '/agente/reservations' ? 'Reservas de área'
    : location.pathname === '/agente/loans' ? 'Préstamos de área'
    : location.pathname === '/agente/inventory' ? 'Inventario de equipos'
    : location.pathname.startsWith('/agente') ? 'Panel de área'
    : location.pathname === '/admin' ? 'Administración'
    : location.pathname === '/admin/users' ? 'Usuarios institucionales'
    : location.pathname === '/admin/resources' ? 'Recursos y categorías'
    : location.pathname === '/admin/reports' ? 'Reportes'
    : location.pathname === '/admin/audit' ? 'Auditoría'
    : location.pathname.startsWith('/admin') ? 'Administración'
    : location.pathname === '/login' ? 'Acceso institucional'
    : location.pathname === '/register' ? 'Crear cuenta'
    : location.pathname === '/forgot-password' ? 'Recuperar acceso'
    : location.pathname === '/reset-password' ? 'Nueva contraseña' : 'Página no encontrada';

  useEffect(() => {
    document.title = `SIARE | ${currentPage}`;
    if (previousPath.current !== location.pathname) {
      closeMenu();
      mainRef.current?.focus();
      window.scrollTo(0, 0);
      previousPath.current = location.pathname;
    }
  }, [location.pathname, currentPage]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)');
    const onResize = () => { if (desktop.matches) closeMenu(); };
    desktop.addEventListener('change', onResize);
    return () => desktop.removeEventListener('change', onResize);
  }, []);

  return <div className="min-h-dvh bg-canvas text-ink">
    <a className="skip-link" href="#main-content">Saltar al contenido</a>
    <aside className="sidebar"><Navigation /></aside>
    <dialog ref={dialogRef} className="mobile-navigation" aria-label="Menú de navegación"
      onKeyDown={keepMenuFocus}
      onClick={(event) => { if (event.target === event.currentTarget) closeMenu(); }}
      onClose={() => { if (document.activeElement === document.body) menuRef.current?.focus(); }}>
      <div className="mobile-navigation-content">
        <button type="button" className="icon-button close-menu" onClick={closeMenu} aria-label="Cerrar menú"><X size={22} aria-hidden="true" /></button>
        <Navigation close={closeMenu} navLabel="Navegación móvil" />
      </div>
    </dialog>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumb-group">
          <button ref={menuRef} type="button" className="icon-button open-menu" aria-label="Abrir menú" aria-haspopup="dialog" onClick={() => dialogRef.current?.showModal()}><Menu size={22} aria-hidden="true" /></button>
          <div className="breadcrumb"><span>Mi campus</span><span aria-hidden="true">/</span><strong>{currentPage}</strong></div>
        </div>
        <div className="topbar-actions">
          <span className="visitor-label">{user ? ROLE_LABEL[user.role] : status === 'loading' ? 'Verificando sesión' : status === 'error' ? 'Sesión sin verificar' : 'Visitante'}</span>
          <button type="button" className="icon-button theme-toggle" aria-label={theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro'} title={theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro'} onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
          </button>
          {user ? <button type="button" className="icon-button" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={() => { void logout(); }}><LogOut size={20} aria-hidden="true" /></button>
            : <Link to="/login" className="button button-secondary topbar-login"><LogIn size={18} aria-hidden="true" />Ingresar</Link>}
        </div>
      </header>
      <main id="main-content" ref={mainRef} tabIndex={-1} className="main-content">
        {status === 'anonymous' && message && <p className="session-notice" role="status">{message}</p>}
        <Outlet />
      </main>
      <footer className="workspace-footer"><span>SIARE</span><span>Sistema Integral para el Apartado de Recursos y Espacios</span></footer>
    </div>
  </div>;
}
