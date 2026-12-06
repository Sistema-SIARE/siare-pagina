import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import type { User } from '@supabase/supabase-js';
import { JsonStore } from './data/store.js';
import type { AppRole, Categoria, Recurso, Usuario } from './types/domain.js';
import { tipoUsuarioSchema } from './types/domain.js';

export interface SeedAccount {
  email: string;
  role: Extract<AppRole, 'agente' | 'administrador'>;
}

export interface SeedOptions {
  accounts?: SeedAccount[];
  // La implementación real consulta Auth; las pruebas usan un proveedor sin red.
  findAuthUser?: (email: string) => Promise<User | undefined>;
}

export interface SeedResult {
  categorias: number;
  recursos: number;
  usuarios: number;
  avisos: string[];
}

const categories: Categoria[] = [
  { id: 'cat-auditorio', nombre: 'Auditorio', tipo: 'espacio', activo: true },
  { id: 'cat-cancha', nombre: 'Cancha', tipo: 'espacio', activo: true },
  { id: 'cat-salon', nombre: 'Salón', tipo: 'espacio', activo: true },
  { id: 'cat-laboratorio', nombre: 'Laboratorio', tipo: 'espacio', activo: true },
  { id: 'cat-proyector', nombre: 'Proyector', tipo: 'equipo', activo: true },
  { id: 'cat-bocina', nombre: 'Bocina', tipo: 'equipo', activo: true },
  { id: 'cat-microfono', nombre: 'Micrófono', tipo: 'equipo', activo: true },
  { id: 'cat-laptop', nombre: 'Laptop', tipo: 'equipo', activo: true },
];

type SeedResource = Omit<Recurso, 'created_at' | 'updated_at' | 'estado' | 'activo' | 'imagen_url' | 'cantidad_disponible'>;
const resources: SeedResource[] = [
  { id: 'e1000000-0000-4000-8000-000000000001', nombre: 'Auditorio Principal',
    descripcion: 'Espacio para conferencias y presentaciones académicas.', tipo: 'espacio',
    id_categoria: 'cat-auditorio', ubicacion: 'Edificio A, planta baja', capacidad: 200, cantidad_total: 1 },
  { id: 'e1000000-0000-4000-8000-000000000002', nombre: 'Cancha de Fútbol',
    descripcion: 'Cancha para actividades deportivas de la comunidad institucional.', tipo: 'espacio',
    id_categoria: 'cat-cancha', ubicacion: 'Área deportiva', capacidad: 30, cantidad_total: 1 },
  { id: 'e1000000-0000-4000-8000-000000000003', nombre: 'Sala de Juntas',
    descripcion: 'Sala para reuniones de trabajo y coordinación.', tipo: 'espacio',
    id_categoria: 'cat-salon', ubicacion: 'Edificio B, primer piso', capacidad: 12, cantidad_total: 1 },
  { id: 'e2000000-0000-4000-8000-000000000001', nombre: 'Proyector',
    descripcion: 'Proyectores portátiles con cable de conexión.', tipo: 'equipo',
    id_categoria: 'cat-proyector', ubicacion: 'Almacén de equipos', capacidad: 0, cantidad_total: 5 },
  { id: 'e2000000-0000-4000-8000-000000000002', nombre: 'Bocina',
    descripcion: 'Bocinas amplificadas para eventos académicos.', tipo: 'equipo',
    id_categoria: 'cat-bocina', ubicacion: 'Almacén de equipos', capacidad: 0, cantidad_total: 3 },
  { id: 'e2000000-0000-4000-8000-000000000003', nombre: 'Micrófono',
    descripcion: 'Micrófonos para conferencias y exposiciones.', tipo: 'equipo',
    id_categoria: 'cat-microfono', ubicacion: 'Almacén de equipos', capacidad: 0, cantidad_total: 4 },
];

export async function seed(store: JsonStore, options: SeedOptions = {}): Promise<SeedResult> {
  const result: SeedResult = { categorias: 0, recursos: 0, usuarios: 0, avisos: [] };
  const profiles: Usuario[] = [];
  const accounts = options.accounts ?? [];
  if (accounts.length && !options.findAuthUser) throw new Error('Falta el proveedor de Supabase Auth para sembrar usuarios.');
  if (new Set(accounts.map((a) => a.email.trim().toLowerCase())).size !== accounts.length) {
    throw new Error('Las cuentas de agente y administrador deben ser diferentes.');
  }
  // Resolver todas las cuentas antes de escribir para no dejar perfiles parciales por un fallo de red.
  for (const account of accounts) {
    const auth = await options.findAuthUser!(account.email.trim().toLowerCase());
    if (!auth) {
      result.avisos.push(`No existe en Supabase Auth la cuenta de ${account.role}; no se creó su perfil.`);
      continue;
    }
    if (auth.app_metadata.role !== account.role) {
      result.avisos.push(`La cuenta de ${account.role} no tiene ese rol en Auth; no se creó su perfil.`);
      continue;
    }
    const metadata: Record<string, unknown> = auth.user_metadata;
    const text = (key: string, fallback = '') => typeof metadata[key] === 'string' ? metadata[key] as string : fallback;
    const institutionalType = tipoUsuarioSchema.safeParse(metadata.tipo_usuario);
    profiles.push({
      id: randomUUID(), auth_id: auth.id, nombre: text('nombre', account.role === 'agente' ? 'Encargado' : 'Administrador'),
      apellidos: text('apellidos', 'Institucional'), correo: auth.email ?? account.email,
      matricula: text('matricula'), telefono: text('telefono'),
      tipo_usuario: institutionalType.success ? institutionalType.data : 'administrativo',
      rol: account.role, departamento: text('departamento'), estado: 'activo', created_at: new Date().toISOString(),
    });
  }

  result.categorias = await store.mutate('categorias', (rows) => {
    const missing = categories.filter((category) => !rows.some((row) => row.id === category.id));
    rows.push(...missing);
    return missing.length;
  });
  result.recursos = await store.mutate('recursos', (rows) => {
    const timestamp = new Date().toISOString();
    const missing = resources.filter((resource) => !rows.some((row) => row.id === resource.id));
    rows.push(...missing.map((resource) => ({ ...resource, cantidad_disponible: resource.cantidad_total,
      imagen_url: null, estado: 'disponible' as const, activo: true, created_at: timestamp, updated_at: timestamp })));
    return missing.length;
  });
  if (profiles.length) {
    result.usuarios = await store.mutate('usuarios', (rows) => {
      let added = 0;
      for (const profile of profiles) {
        if (rows.some((row) => row.auth_id === profile.auth_id || row.correo.toLowerCase() === profile.correo.toLowerCase())) continue;
        rows.push(profile);
        added++;
      }
      return added;
    });
  }
  return result;
}

async function main(): Promise<void> {
  const accounts: SeedAccount[] = [];
  if (process.env.SEED_AGENT_EMAIL?.trim()) accounts.push({ email: process.env.SEED_AGENT_EMAIL.trim(), role: 'agente' });
  if (process.env.SEED_ADMIN_EMAIL?.trim()) accounts.push({ email: process.env.SEED_ADMIN_EMAIL.trim(), role: 'administrador' });
  const options: SeedOptions = { accounts };
  if (accounts.length) {
    const url = process.env.SUPABASE_URL?.trim();
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!url || !key) throw new Error('Configura SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY para buscar cuentas existentes.');
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    let users: User[] | undefined;
    options.findAuthUser = async (email) => {
      if (!users) {
        const found: User[] = [];
        for (let page = 1; ; page++) {
          const { data, error } = await client.auth.admin.listUsers({ page, perPage: 1000 });
          if (error) throw new Error('No se pudieron consultar las cuentas de Supabase Auth.');
          found.push(...data.users);
          if (data.users.length < 1000) break;
        }
        users = found;
      }
      return users.find((user) => user.email?.toLowerCase() === email);
    };
  }
  const store = await JsonStore.open();
  const result = await seed(store, options);
  console.log(`Datos iniciales: ${result.categorias} categorías, ${result.recursos} recursos y ${result.usuarios} usuarios nuevos.`);
  for (const warning of result.avisos) console.warn(warning);
  console.log(`Persistencia local: ${store.directory}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'No se pudieron crear los datos iniciales.');
    process.exitCode = 1;
  });
}
