import { z } from 'zod';
import { resolveDataDir } from './paths.js';
import { isIP } from 'node:net';

export class ConfigurationError extends Error {}

const httpUrl = z.url().refine((value) => {
  try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; }
});
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  HOST: z.string().trim().default('127.0.0.1').refine((value) => isIP(value) !== 0),
  SUPABASE_URL: httpUrl,
  SUPABASE_ANON_KEY: z.string().trim().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(1),
  STORAGE_BUCKET: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).default('recursos'),
  TIME_ZONE: z.string().default('America/Mazatlan').refine((value) => {
    try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
  }),
  RETURN_DAMAGED_TO_AVAILABLE: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  FRONTEND_URL: httpUrl.default('http://localhost:4173'),
  CORS_ORIGIN: z.string().default('http://localhost:4173,http://localhost:5152,http://localhost:8081'),
  DATA_DIR: z.string().optional(),
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  host: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  storageBucket: string;
  timeZone: string;
  returnDamagedToAvailable: boolean;
  frontendUrl: string;
  corsOrigins: string[];
  dataDir: string;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))];
    throw new ConfigurationError(`Configuración incompleta o inválida: ${fields.join(', ')}. Revisa backend/.env.`);
  }
  const env = parsed.data;
  const corsOrigins = env.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean);
  if (!corsOrigins.length || corsOrigins.some((origin) => {
    try { return new URL(origin).origin !== origin || !httpUrl.safeParse(origin).success; }
    catch { return true; }
  })) throw new ConfigurationError('CORS_ORIGIN debe contener orígenes HTTP completos separados por comas, sin comodines.');
  return {
    nodeEnv: env.NODE_ENV, port: env.PORT, host: env.HOST, supabaseUrl: env.SUPABASE_URL.replace(/\/$/, ''),
    supabaseAnonKey: env.SUPABASE_ANON_KEY, supabaseServiceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
    storageBucket: env.STORAGE_BUCKET,
    timeZone: env.TIME_ZONE,
    returnDamagedToAvailable: env.RETURN_DAMAGED_TO_AVAILABLE,
    frontendUrl: env.FRONTEND_URL.replace(/\/$/, ''), corsOrigins,
    dataDir: resolveDataDir(env.DATA_DIR ?? 'data'),
  };
}
