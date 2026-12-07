import { Link } from 'react-router-dom';
import { Building2, CalendarDays, DoorOpen, LogIn, Monitor, Settings2, ShieldCheck } from 'lucide-react';

const sections = {
  spaces: { title: 'Espacios', description: 'Encuentra un lugar para tu próxima actividad.', icon: Building2, heading: 'El catálogo de espacios estará disponible pronto.', detail: 'Aquí podrás consultar los espacios del campus, su disponibilidad y los horarios para solicitar un apartado.' },
  equipment: { title: 'Equipos', description: 'Herramientas de apoyo para tus proyectos.', icon: Monitor, heading: 'El catálogo de equipos estará disponible pronto.', detail: 'Aquí podrás consultar el equipo institucional, sus existencias y solicitar un préstamo.' },
  requests: { title: 'Mis solicitudes', description: 'Tus apartados y préstamos en un solo lugar.', icon: CalendarDays, heading: 'El seguimiento de solicitudes estará disponible pronto.', detail: 'Desde aquí podrás consultar el estado y los detalles de cada solicitud de tu cuenta institucional.' },
  login: { title: 'Acceso institucional', description: 'Tu cuenta de la comunidad universitaria.', icon: LogIn, heading: 'El acceso a tu cuenta estará disponible pronto.', detail: 'Podrás ingresar con tu correo institucional para solicitar recursos y consultar tus apartados.' },
  agent: { title: 'Panel de área', description: 'Organiza las solicitudes de tu comunidad.', icon: ShieldCheck, heading: 'La gestión de solicitudes estará disponible pronto.', detail: 'Aquí podrás revisar apartados, autorizar préstamos y registrar devoluciones.' },
  admin: { title: 'Administración', description: 'Gestiona los recursos y usuarios institucionales.', icon: Settings2, heading: 'Las herramientas de administración estarán disponibles pronto.', detail: 'Aquí podrás administrar usuarios, recursos y categorías, y consultar los reportes del campus.' },
  missing: { title: 'Página no encontrada', description: 'No encontramos la dirección que intentaste abrir.', icon: DoorOpen, heading: 'Esta página no está disponible.', detail: 'Vuelve al inicio para explorar los espacios y equipos del campus.' },
};

// Las pantallas funcionales reemplazarán estos estados durante sus fases del plan.
export function Section({ section }: { section: keyof typeof sections }) {
  const { title, description, icon: Icon, heading, detail } = sections[section];
  return <>
    <div className="page-heading"><div><p className="eyebrow">Recursos y espacios</p><h1>{title}</h1><p className="page-description">{description}</p></div></div>
    <section className="empty-panel" aria-labelledby="section-title">
      <div className="empty-icon"><Icon size={32} strokeWidth={1.5} aria-hidden="true" /></div>
      <h2 id="section-title">{heading}</h2><p>{detail}</p>
      <Link to="/" className="button button-secondary">Volver al inicio</Link>
    </section>
  </>;
}
