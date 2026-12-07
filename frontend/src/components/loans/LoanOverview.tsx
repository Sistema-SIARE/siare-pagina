import { CalendarClock, Package, Clock3, CheckCircle2 } from 'lucide-react';
import type { LoanView } from '../../types';
import { formatTimestamp } from '../../utils/dates';
import { useResources } from '../../hooks/useResources';

export function LoanOverview({ loans }: { loans: LoanView[] }) {
  const metrics = [
    {label:'Por revisar',value:loans.filter(l=>l.estado==='pendiente').length,icon:Clock3,tone:'pending'},
    {label:'En préstamo',value:loans.filter(l=>['autorizado','entregado'].includes(l.estado)).length,icon:Package,tone:'active'},
    {label:'Devueltos',value:loans.filter(l=>l.estado==='devuelto').length,icon:CheckCircle2,tone:'returned'},
  ];
  return <section className="loan-overview" aria-label="Resumen de préstamos">{metrics.map(({label,value,icon:Icon,tone})=><article className={`loan-metric ${tone}`} key={label}><span className="loan-metric-icon"><Icon size={21} aria-hidden="true" /></span><div><strong>{value}</strong><p>{label}</p></div></article>)}</section>;
}

export function LoanEquipment({ loan }: { loan: LoanView }) {
  const resources = useResources({tipo:'equipo'});
  return <ul className="loan-equipment">{loan.items.map(item=>{
    const image = resources.data?.find(r=>r.id===item.id_recurso)?.imagen_url;
    return <li key={item.id_recurso}><span className="loan-equipment-icon">{image ? <img src={image} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display='none';}} /> : <Package size={21} aria-hidden="true" />}</span><span className="loan-equipment-name">{item.nombre ?? 'Equipo'}<small>Equipo solicitado</small></span><span className="loan-quantity">{item.cantidad}<small>{item.cantidad===1?'unidad':'unidades'}</small></span></li>;
  })}</ul>;
}

export function LoanSchedule({ loan }: { loan: LoanView }) {
  return <div className="loan-schedule"><div><CalendarClock size={17} aria-hidden="true"/><span>Salida programada<strong>{formatTimestamp(loan.fecha_salida)}</strong></span></div><div><CalendarClock size={17} aria-hidden="true"/><span>Devolución esperada<strong>{formatTimestamp(loan.fecha_devolucion_esperada)}</strong></span></div></div>;
}
