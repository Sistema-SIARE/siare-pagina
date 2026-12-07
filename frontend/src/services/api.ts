import axios, { type AxiosInstance } from 'axios';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Login, renovación y logout explícito no consumen la sesión implícita. */
    authPolicy?: 'none';
    sessionGeneration?: number;
  }
}

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string,
    public readonly details: Record<string, unknown> = {}) { super(message); }
}

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function apiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? 0;
    const data: unknown = error.response?.data;
    if (record(data) && record(data.error) && typeof data.error.message === 'string' && typeof data.error.code === 'string') {
      return new ApiError(status, data.error.code, data.error.message.slice(0, 300), record(data.error.details) ? data.error.details : {});
    }
    if (status === 0 || status >= 500) {
      return new ApiError(
        status,
        status === 0 ? 'SIN_CONEXION' : 'SERVICIO_NO_DISPONIBLE',
        'No pudimos conectar con el servicio. Verifica que la API esté ejecutándose e intenta nuevamente.',
      );
    }
    return new ApiError(status, 'RESPUESTA_INVALIDA', 'No fue posible completar la operación. Intenta nuevamente.');
  }
  return new ApiError(0, 'ERROR_INESPERADO', 'No fue posible completar la operación. Intenta nuevamente.');
}

export function createApiClient(baseURL = '/api'): AxiosInstance {
  return axios.create({ baseURL, timeout: 15000, headers: { Accept: 'application/json' } });
}

export function bindSession(client: AxiosInstance, hooks: {
  current: () => { accessToken: string; generation: number } | null;
  invalidate: (generation: number) => void;
}): () => void {
  const request = client.interceptors.request.use((config) => {
    const session = hooks.current();
    if (config.authPolicy !== 'none' && session) {
      config.headers.set('Authorization', `Bearer ${session.accessToken}`);
      config.sessionGeneration = session.generation;
    }
    return config;
  });
  const response = client.interceptors.response.use((value) => value, (error: unknown) => {
    const failure = apiError(error);
    if (axios.isAxiosError(error) && error.config?.sessionGeneration !== undefined &&
      (failure.status === 401 || (failure.status === 403 && ['CUENTA_INACTIVA', 'PERFIL_NO_REGISTRADO'].includes(failure.code)))) {
      hooks.invalidate(error.config.sessionGeneration);
    }
    return Promise.reject(failure);
  });
  return () => { client.interceptors.request.eject(request); client.interceptors.response.eject(response); };
}

export const api = createApiClient(import.meta.env?.VITE_API_URL || '/api');
