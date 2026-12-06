import { fileURLToPath } from 'node:url';
import { isAbsolute, resolve } from 'node:path';

// Funciona tanto desde src/ como desde dist/src/ y no depende del cwd.
const compiled = fileURLToPath(import.meta.url).replaceAll('\\', '/').includes('/dist/src/');
export const backendRoot = fileURLToPath(new URL(compiled ? '../../../' : '../../', import.meta.url));

export function resolveDataDir(value = process.env.DATA_DIR): string {
  const directory = value?.trim() || 'data';
  return isAbsolute(directory) ? directory : resolve(backendRoot, directory);
}
