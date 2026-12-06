import type { JsonStore } from '../data/store.js';
import { JsonRepository } from './repository.js';

export function prestamosRepository(store: JsonStore) {
  return new JsonRepository(store, 'prestamos');
}
