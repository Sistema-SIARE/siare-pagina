import type { JsonStore } from '../data/store.js';
import { JsonRepository } from './repository.js';

export function auditoriaRepository(store: JsonStore) {
  return new JsonRepository(store, 'auditoria');
}
