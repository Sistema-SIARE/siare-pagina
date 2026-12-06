import type { JsonStore } from '../data/store.js';
import { JsonRepository } from './repository.js';

export function reservasRepository(store: JsonStore) {
  return new JsonRepository(store, 'reservas');
}
