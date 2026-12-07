export type Role = 'usuario' | 'agente' | 'administrador';
export type TipoUsuario = 'alumno' | 'docente' | 'directivo' | 'administrativo';
export type ResourceType = 'espacio' | 'equipo';

export const ROLE_HOME: Record<Role, string> = {
  usuario: '/espacios', agente: '/agente', administrador: '/admin',
};
export const ROLE_LABEL: Record<Role, string> = {
  usuario: 'Solicitante', agente: 'Encargado de Área', administrador: 'Administrador',
};
export const USER_TYPE_LABEL: Record<TipoUsuario, string> = {
  alumno: 'Alumno', docente: 'Docente', directivo: 'Directivo', administrativo: 'Administrativo',
};

export interface AuthUser {
  can_manage_catalog?: boolean;
  id: string;
  email: string;
  role: Role;
  tipo_usuario: TipoUsuario;
}

export interface SessionTokens {
  access_token: string;
  refresh_token: string;
  /** Segundos desde epoch, igual que el contrato del backend. */
  expires_at: number;
}

export interface UserProfile {
  id: string; auth_id: string; nombre: string; apellidos: string; correo: string;
  matricula: string; telefono: string; tipo_usuario: TipoUsuario; rol: Role;
  departamento: string; estado: 'activo' | 'inactivo'; created_at: string;
}

export interface Category {
  id: string; nombre: string; tipo: ResourceType; activo: boolean;
}

export interface Resource {
  id: string; nombre: string; descripcion: string; tipo: ResourceType;
  id_categoria: string; ubicacion: string; capacidad: number;
  cantidad_total: number; cantidad_disponible: number; imagen_url: string | null;
  estado: 'disponible' | 'mantenimiento' | 'inactivo'; activo: boolean;
  created_at: string; updated_at: string;
}

export type ReservationStatus = 'pendiente' | 'aprobada' | 'en_curso' | 'finalizada' | 'rechazada' | 'cancelada';
export interface Reservation {
  id: string; id_recurso: string; id_usuario: string; fecha: string;
  hora_inicio: string; hora_fin: string; motivo: string; asistentes_estimados: number;
  estado: ReservationStatus; motivo_rechazo: string | null; revisado_por: string | null;
  revisado_en: string | null; created_at: string; updated_at: string;
}

export interface ReservationRequester {
  nombre: string;
  apellidos: string;
  tipo_usuario: TipoUsuario;
}

export interface ReservationResource {
  nombre: string;
  ubicacion: string;
}

/** Respuesta privada de reservas: incluye solo el resumen permitido de personas y recursos. */
export interface ReservationView extends Reservation {
  solicitante: ReservationRequester | null;
  recurso: ReservationResource | null;
}

export interface CreateReservationInput {
  id_recurso: string;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  motivo: string;
  asistentes_estimados: number;
}

export type SlotStatus = 'libre' | 'en_revision' | 'ocupado' | 'bloqueado';
export interface AvailabilitySlot {
  hora_inicio: string;
  hora_fin: string;
  estado: SlotStatus;
}

export interface DayAvailability {
  id_recurso: string;
  fecha: string;
  zona_horaria: string;
  bloqueado: boolean;
  franjas: AvailabilitySlot[];
}

export interface CalendarDay {
  fecha: string;
  bloqueado: boolean;
  franjas: AvailabilitySlot[];
}

export interface ResourceCalendar {
  id_recurso: string;
  desde: string;
  hasta: string;
  zona_horaria: string;
  dias: CalendarDay[];
}

export interface ResourceFilters {
  tipo?: ResourceType;
  categoria?: string;
  q?: string;
  disponible?: boolean;
}

export type LoanStatus = 'pendiente' | 'autorizado' | 'entregado' | 'devuelto' | 'rechazado' | 'cancelado';
export type ReturnCondition = 'buena' | 'regular' | 'danada';
export interface LoanItem {
  id_recurso: string;
  cantidad: number;
}
export interface Loan {
  id: string; id_usuario: string; id_agente: string | null; motivo: string;
  fecha_salida: string; fecha_devolucion_esperada: string; fecha_devolucion_real: string | null;
  receptor_nombre: string | null; receptor_matricula: string | null; receptor_correo: string | null;
  items: LoanItem[]; estado: LoanStatus;
  condicion_devolucion: ReturnCondition | null;
  observaciones_devolucion: string | null; motivo_rechazo: string | null;
  created_at: string; updated_at: string;
}

export interface LoanItemView extends LoanItem {
  nombre: string | null;
}

export interface LoanRequester {
  nombre: string;
  apellidos: string;
  matricula: string;
  correo: string;
  tipo_usuario: TipoUsuario;
}

export interface LoanView extends Omit<Loan, 'items'> {
  items: LoanItemView[];
  solicitante: LoanRequester | null;
}

export interface CreateLoanInput {
  fecha_salida: string;
  fecha_devolucion_esperada: string;
  motivo: string;
  items: LoanItem[];
}

export interface EquipmentAvailability {
  id_recurso: string;
  cantidad_total: number;
  cantidad_disponible: number;
  prestamos_activos: number;
  cantidad_comprometida: number;
  estado: Resource['estado'];
  desde?: string;
  hasta?: string;
  cantidad_proyectada?: number;
}

export interface InventoryItemView extends Resource {
  cantidad_comprometida: number;
  cantidad_fuera_de_servicio: number;
}

export interface AgentReservationFilters {
  estado?: ReservationStatus | '';
  fecha?: string;
  id_recurso?: string;
}

export interface AuthorizeLoanInput {
  fecha_salida: string;
  fecha_devolucion_esperada: string;
  receptor_nombre: string;
  receptor_matricula: string;
  receptor_correo: string;
}

export interface ReturnLoanInput {
  condicion_devolucion: ReturnCondition;
  observaciones_devolucion: string;
  fecha_devolucion_real?: string;
}

export interface AdjustInventoryInput {
  cantidad_total?: number;
  cantidad_disponible?: number;
  estado?: Resource['estado'];
}

export interface AdminUserFilters {
  rol?: Role | '';
  tipo_usuario?: TipoUsuario | '';
  estado?: 'activo' | 'inactivo' | '';
  q?: string;
}

export interface AdminCreateUserInput {
  email: string;
  password: string;
  nombre: string;
  apellidos: string;
  matricula: string;
  tipo_usuario: TipoUsuario;
  departamento: string;
  telefono: string;
  rol: Role;
}

export interface AdminUpdateUserInput {
  rol?: Role;
  tipo_usuario?: TipoUsuario;
  departamento?: string;
  estado?: 'activo' | 'inactivo';
}

export interface AdminCreateResourceInput {
  nombre: string;
  descripcion: string;
  tipo: ResourceType;
  id_categoria: string;
  ubicacion: string;
  capacidad: number;
  cantidad_total: number;
  estado: Resource['estado'];
  activo: boolean;
}

export interface AdminUpdateResourceInput {
  nombre: string;
  descripcion: string;
  tipo: ResourceType;
  id_categoria: string;
  ubicacion: string;
  capacidad: number;
  estado?: Resource['estado'];
  activo?: boolean;
}

export interface AdminCategoryInput {
  nombre: string;
  tipo: ResourceType;
  activo: boolean;
}

export interface AdminStats {
  generado_en: string;
  zona_horaria: string;
  usuarios: { total: number; activos: number; por_rol: Record<Role, number> };
  recursos: { total: number; activos: number; espacios: number; equipos: number };
  reservas: { total: number; por_estado: Record<ReservationStatus, number> };
  prestamos: { total: number; activos: number; vencidos: number; devueltos: number; por_estado: Record<LoanStatus, number> };
}

export interface SpaceUsageRow {
  id_recurso: string;
  nombre: string;
  total: number;
  por_estado: Record<ReservationStatus, number>;
  horas_solicitadas: number;
  horas_confirmadas: number;
}

export interface PeakHourRow {
  hora: string;
  minutos_reservados: number;
  reservas: number;
}

export interface UsageReport {
  generado_en: string;
  periodo: { desde: string; hasta: string; zona_horaria: string };
  total: number;
  por_estado: Record<ReservationStatus, number>;
  horas_solicitadas: number;
  horas_confirmadas: number;
  por_espacio: SpaceUsageRow[];
  horas_pico: PeakHourRow[];
}

export interface EquipmentDemandRow {
  id_recurso: string;
  nombre: string;
  solicitudes: number;
  unidades_solicitadas: number;
  unidades_autorizadas: number;
  unidades_devueltas: number;
}

export interface LoansReport {
  generado_en: string;
  periodo: { desde: string; hasta: string; zona_horaria: string };
  total: number;
  por_estado: Record<LoanStatus, number>;
  activos: number;
  vencidos: number;
  devueltos: number;
  equipos_mas_solicitados: EquipmentDemandRow[];
}

export type AuditEntity = 'usuario' | 'recurso' | 'categoria' | 'reserva' | 'prestamo';

export interface AuditQuery {
  desde?: string;
  hasta?: string;
  accion?: string;
  entidad?: AuditEntity | '';
  id_usuario?: string;
  id_entidad?: string;
  page?: number;
  limit?: number;
}

export interface AuditEvent {
  id: string;
  id_usuario: string;
  accion: string;
  entidad: string;
  id_entidad: string;
  detalle: Record<string, unknown>;
  created_at: string;
}

export interface AuditPage {
  events: AuditEvent[];
  pagination: { page: number; limit: number; total: number; pages: number };
}
