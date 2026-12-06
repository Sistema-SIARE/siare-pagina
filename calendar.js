// One date cursor is shared by the day, week and month views.
let calendarView = 'week';
let calendarDate = '2026-12-07';
const calParse = value => new Date(value + 'T12:00:00');
const calISO = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
const calAdd = (date, days) => { const next=calParse(date); next.setDate(next.getDate()+days); return calISO(next); };
const calMonday = date => calAdd(date, -(calParse(date).getDay()+6)%7);
const calToday = () => calISO(new Date());
const calClosed = date => [0,6].includes(calParse(date).getDay());
const calCanBook = date => !calClosed(date) && date >= '2026-12-07' && date >= calToday();
const calFormat = (date, options) => calParse(date).toLocaleDateString('es-MX',options);
const calType = row => row.status==='Pendiente' ? 'yellow' : resource(row.resource)?.type==='Equipo' ? 'blue' : '';
const calMinutes = time => Number(time.slice(0,2))*60+Number(time.slice(3));
const calTime = minutes => `${String(Math.floor(minutes/60)).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`;

function calendarNavigate(shift) {
  if (!shift) calendarDate=calToday();
  else if(calendarView==='month') {
    // Clamp January 31 to February's last day instead of skipping a month.
    const d=calParse(calendarDate),day=d.getDate();
    d.setDate(1); d.setMonth(d.getMonth()+shift);
    const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
    d.setDate(Math.min(day,last));calendarDate=calISO(d);
  } else calendarDate=calAdd(calendarDate,shift*(calendarView==='week'?7:1));
  render();
}

function calendarRows() {
  return db.reservations.filter(r=>approved(r)&&(resourceFilter==='Todos'||r.resource===resourceFilter)).sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start)||a.id.localeCompare(b.id));
}

function calendar(full=false) {
  const rows=calendarRows();
  const title=calendarView==='day'
    ? calFormat(calendarDate,{weekday:'long',day:'numeric',month:'long'})
    : calFormat(calendarDate,{month:'long',year:'numeric'});
  const start=calendarView==='month'?calendarDate.slice(0,7)+'-01':calendarView==='week'?calMonday(calendarDate):calendarDate;
  const end=calendarView==='month'?calISO(new Date(calParse(start).getFullYear(),calParse(start).getMonth()+1,0)):calendarView==='week'?calAdd(start,full?6:4):calendarDate;
  const visible=rows.filter(row=>row.date>=start&&row.date<=end);
  const caption=calendarView==='week'?`${human(start)} – ${calFormat(end,{day:'numeric',month:'short',year:'numeric'})}`:calendarView==='day'?'Disponibilidad por recurso':'Todos los apartados del mes';
  const pending=visible.filter(row=>row.status==='Pendiente').length;
  return `<section class="panel agenda-panel ${full?'full-calendar':'compact-calendar'}">
    <div class="agenda-heading"><div class="agenda-title-group"><span class="agenda-kicker">${calendarView==='day'?'Agenda del día':calendarView==='week'?'Agenda semanal':'Agenda mensual'}</span><h2 class="agenda-period" aria-live="polite">${title}</h2><p>${caption}</p></div>
      <div class="agenda-header-actions">${full?`<label class="agenda-resource-filter"><span>${icon('building')} Recurso</span><select id="calendar-resource" aria-label="Filtrar calendario por recurso"><option value="Todos">Todos los recursos</option>${db.resources.map(r=>`<option value="${r.id}" ${resourceFilter===r.id?'selected':''}>${esc(r.name)}</option>`).join('')}</select></label>`:''}
      <div class="agenda-view-switch" role="group" aria-label="Vista del calendario">${[['day','Día'],['week','Semana'],['month','Mes']].map(([value,label])=>`<button data-action="calendar-view" data-value="${value}" aria-pressed="${calendarView===value}" class="${calendarView===value?'active':''}">${label}</button>`).join('')}</div>
      </div>
    </div>
    <div class="agenda-navigation"><div class="agenda-date-controls"><button data-action="calendar-nav" data-shift="-1" aria-label="Período anterior">${icon('left')}</button><button data-action="calendar-nav" data-shift="0">Hoy</button><button data-action="calendar-nav" data-shift="1" aria-label="Período siguiente">${icon('right')}</button></div><label class="agenda-date-picker"><span class="sr-only">Ir a una fecha</span><input id="calendar-date" type="date" value="${calendarDate}" aria-label="Ir a una fecha"></label><div class="agenda-period-summary"><span>${visible.length} ${visible.length===1?'apartado':'apartados'}</span>${pending?`<span class="agenda-pending-summary">${pending} por confirmar</span>`:''}</div></div>
    ${calendarView==='month'?calendarMonth(rows,full):calendarTimeGrid(rows,full)}
    <div class="legend agenda-legend"><span><i></i>Espacios</span><span><i class="blue"></i>Equipos</span><span><i class="yellow"></i>Por confirmar</span><span class="agenda-hours">${icon('clock')} Lun–vie · 09:00–16:00</span></div>
  </section>`;
}

function calendarMonth(rows,full) {
  const date=calParse(calendarDate),first=calISO(new Date(date.getFullYear(),date.getMonth(),1));
  const start=calMonday(first),last=new Date(date.getFullYear(),date.getMonth()+1,0).getDate();
  const leading=(calParse(first).getDay()+6)%7;
  const days=Math.ceil((leading+last)/7)*7;
  return `<div class="agenda-month-scroll"><div class="agenda-month ${full?'':'month-compact'}"><div class="month-weekdays">${['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(d=>`<span>${d}</span>`).join('')}</div><div class="month-days">${Array.from({length:days},(_,i)=>{
    const day=calAdd(start,i),outside=calParse(day).getMonth()!==date.getMonth(),events=rows.filter(r=>r.date===day),limit=full?3:2;
    return `<div class="month-cell ${outside?'outside-month':''} ${calClosed(day)?'closed-day':''} ${day===calendarDate?'selected-month-day':''}"><button class="month-day-number ${day===calToday()?'is-today':''}" data-action="calendar-day" data-date="${day}" aria-label="Ver agenda del ${calFormat(day,{day:'numeric',month:'long',year:'numeric'})}"><span>${Number(day.slice(-2))}</span>${calClosed(day)?'<small>Cerrado</small>':events.length?`<small class="month-day-count">${events.length}</small>`:''}</button><div class="month-events">${events.slice(0,limit).map(r=>`<button class="month-event ${calType(r)}" data-action="detail" data-id="${r.id}" title="${esc(resource(r.resource)?.name)} · ${r.start}–${r.end} · ${esc(r.user)}"><strong>${r.start}–${r.end}</strong><span>${esc(resource(r.resource)?.name)}</span></button>`).join('')}${events.length>limit?`<button class="month-more" data-action="calendar-day" data-date="${day}">+${events.length-limit} más</button>`:''}</div><button class="month-open" data-action="calendar-day" data-date="${day}" aria-label="Abrir agenda del ${day}"><span>${events.length?'Ver agenda':calClosed(day)?'Sin servicio':'Ver horarios'}</span></button></div>`;
  }).join('')}</div></div></div>`;
}

// Split simultaneous bookings of different resources into readable columns.
function calendarEventLayout(rows) {
  let group=[],until=-1; const placed=[];
  const finish=()=>{if(!group.length)return;const ends=[];for(const r of group){const begin=calMinutes(r.start);let column=ends.findIndex(end=>end<=begin);if(column<0)column=ends.length;ends[column]=calMinutes(r.end);r.column=column}for(const r of group)placed.push({...r,columns:ends.length});group=[]};
  for(const record of rows){const r={...record};if(calMinutes(r.start)>=until){finish();until=-1}group.push(r);until=Math.max(until,calMinutes(r.end))}finish();return placed;
}

function calendarTimeGrid(rows,full) {
  const hourSize=full?84:64,slotSize=hourSize/2;
  let columns;
  if(calendarView==='day') columns=db.resources.filter(r=>resourceFilter==='Todos'||r.id===resourceFilter).map(r=>({date:calendarDate,id:r.id,label:r.name,subtitle:r.status==='Mantenimiento'?'Mantenimiento':r.type,closed:calClosed(calendarDate)||r.status!=='Disponible'}));
  else columns=Array.from({length:full?7:5},(_,i)=>{const date=calAdd(calMonday(calendarDate),i);return {date,label:calFormat(date,{weekday:'short'}),subtitle:Number(date.slice(-2)),closed:calClosed(date)}});
  return `<div class="agenda-grid-scroll"><div class="agenda-time-grid ${calendarView==='day'?'agenda-day-view':''}" style="--columns:${columns.length};--hour-size:${hourSize}px;--slot-size:${slotSize}px;--body-size:${hourSize*7}px;--agenda-min:${calendarView==='day'?Math.max(440,columns.length*174+64):full?910:660}px;${calendarView==='week'&&full?'--grid-columns:64px repeat(5,minmax(0,1fr)) repeat(2,minmax(0,.7fr));':''}"><div class="agenda-time-corner">Hora</div>${columns.map(c=>`<div class="agenda-column-heading ${c.date===calToday()?'today-heading':''} ${c.date===calendarDate?'selected-column-heading':''} ${c.closed?'closed-heading':''}">${c.id?`<b>${esc(c.label)}</b><small>${esc(c.subtitle)}</small>`:`<button data-action="calendar-day" data-date="${c.date}"><span>${c.label}</span><b>${c.subtitle}</b>${c.closed?'<small>Cerrado</small>':''}</button>`}</div>`).join('')}<div class="agenda-time-axis">${Array.from({length:7},(_,i)=>`<span style="top:${i*hourSize}px">${calTime(540+i*60)}</span>`).join('')}</div>${columns.map(c=>{
    const events=calendarEventLayout(rows.filter(r=>r.date===c.date&&(!c.id||r.resource===c.id)));
    return `<div class="agenda-time-column ${c.closed?'closed-column':''} ${c.date===calendarDate?'selected-time-column':''}">${c.closed?'':Array.from({length:14},(_,i)=>{const start=calTime(540+i*30);return `<button class="agenda-slot" style="top:${i*slotSize}px" data-action="calendar-slot" data-date="${c.date}" data-time="${start}" data-resource="${c.id||(resourceFilter==='Todos'?'':resourceFilter)}" aria-label="Apartar ${c.id?esc(c.label):'recurso'} el ${human(c.date)} a las ${start}" ${calCanBook(c.date)&&can('reservations.create')?'':'disabled'}><span>+ Apartar</span></button>`}).join('')}${events.map(r=>{
      const top=(Math.max(540,calMinutes(r.start))-540)*hourSize/60,height=(Math.min(960,calMinutes(r.end))-Math.max(540,calMinutes(r.start)))*hourSize/60;if(height<=0)return '';
      return `<button class="agenda-event ${calType(r)} ${height<65?'short-event':''} ${height<56?'micro-event':''}" style="top:${top+2}px;height:${Math.max(14,height-4)}px;left:calc(${r.column/r.columns*100}% + 5px);width:calc(${100/r.columns}% - 10px)" data-action="detail" data-id="${r.id}" title="${esc(resource(r.resource)?.name)} · ${r.start}–${r.end} · ${esc(r.user)}" aria-label="${esc(resource(r.resource)?.name)}, ${r.start} a ${r.end}, ${esc(r.status)}"><span class="agenda-event-time">${r.start}–${r.end}</span><b>${esc(resource(r.resource)?.name)}</b><small>${r.private?'Horario ocupado':esc(r.user)}</small>${calendarView==='day'&&!r.private&&height>=130?`<span class="agenda-event-purpose">${esc(r.purpose)}</span>`:''}${r.status==='Pendiente'&&height>=130?'<span class="agenda-event-status">Por confirmar</span>':''}</button>`;
    }).join('')}</div>`;
  }).join('')}</div></div>${calendarView==='day'&&calClosed(calendarDate)?'<p class="agenda-empty-note">No hay servicio en fin de semana. Puedes consultar los apartados de otros días.</p>':''}`;
}

function handleCalendarAction(button) {
  const action=button.dataset.action;
  if(action==='calendar-view'){
    calendarView=button.dataset.value;render();
    document.querySelector(`[data-action="calendar-view"][data-value="${calendarView}"]`)?.focus({preventScroll:true});
  }
  else if(action==='calendar-nav'){
    const shift=Number(button.dataset.shift);calendarNavigate(shift);
    document.querySelector(`[data-action="calendar-nav"][data-shift="${shift}"]`)?.focus({preventScroll:true});
  }
  else if(action==='calendar-day'){calendarDate=button.dataset.date;calendarView='day';render()}
  else if(action==='calendar-slot'){
    reservationForm({resourceId:button.dataset.resource,date:button.dataset.date,start:button.dataset.time,end:calTime(Math.min(960,calMinutes(button.dataset.time)+60))});
  }
}
