import { useEffect, useRef, type KeyboardEvent } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Building2, CalendarDays, CircleHelp, Home, LogIn, Menu, Monitor, Moon, Sun, X } from 'lucide-react';
import clsx from 'clsx';
import { useTheme } from '../../context/ThemeContext';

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

function Navigation({ close }: { close?: () => void }) {
  return <>
    <Link to="/" className="brand" onClick={close} aria-label="SIARE, inicio">
      SIARE<span>Recursos y espacios</span>
    </Link>
    <div className="campus-label"><Building2 size={20} aria-hidden="true" /><span>Campus universitario<small>Comunidad institucional</small></span></div>
    <nav aria-label="Navegación principal">
      <p className="nav-label">Explorar</p>
      {navigation.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'}
        className={({ isActive }) => clsx('nav-link', isActive && 'active')} onClick={close}>
        <Icon size={20} aria-hidden="true" />{label}
      </NavLink>)}
      <p className="nav-label account-nav">Mi actividad</p>
      <NavLink to="/account/reservations" className={({ isActive }) => clsx('nav-link', isActive && 'active')} onClick={close}>
        <CalendarDays size={20} aria-hidden="true" />Mis solicitudes
      </NavLink>
    </nav>
    <div className="sidebar-footer">
      <div className="sidebar-help"><CircleHelp size={20} aria-hidden="true" /><p>¿Necesitas ayuda?<span>Acércate al encargado de tu área.</span></p></div>
      <Link to="/login" className="button button-secondary sidebar-login" onClick={close}><LogIn size={18} aria-hidden="true" />Acceso institucional</Link>
    </div>
  </>;
}

export function PublicShell() {
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const previousPath = useRef(location.pathname);
  const closeMenu = () => dialogRef.current?.close();
  const currentPage = location.pathname === '/' ? 'Inicio'
    : location.pathname === '/espacios' ? 'Espacios'
    : location.pathname === '/equipos' ? 'Equipos'
    : location.pathname === '/account/reservations' ? 'Mis solicitudes'
    : location.pathname === '/login' ? 'Acceso institucional' : 'Página no encontrada';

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
        <Navigation close={closeMenu} />
      </div>
    </dialog>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumb-group">
          <button ref={menuRef} type="button" className="icon-button open-menu" aria-label="Abrir menú" aria-haspopup="dialog" onClick={() => dialogRef.current?.showModal()}><Menu size={22} aria-hidden="true" /></button>
          <div className="breadcrumb"><span>Mi campus</span><span aria-hidden="true">/</span><strong>{currentPage}</strong></div>
        </div>
        <div className="topbar-actions">
          <span className="visitor-label">Visitante</span>
          <button type="button" className="icon-button theme-toggle" aria-label={theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro'} title={theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro'} onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
          </button>
          <Link to="/login" className="button button-secondary topbar-login"><LogIn size={18} aria-hidden="true" />Ingresar</Link>
        </div>
      </header>
      <main id="main-content" ref={mainRef} tabIndex={-1} className="main-content"><Outlet /></main>
      <footer className="workspace-footer"><span>SIARE</span><span>Sistema Integral para el Apartado de Recursos y Espacios</span></footer>
    </div>
  </div>;
}
