import type { JsonStore } from '../data/store.js';
import { JsonRepository } from './repository.js';

export function bloqueosRepository(store: JsonStore) {
  return new JsonRepository(store, 'bloqueos');
}
