import type { JsonStore } from '../data/store.js';
import { JsonRepository } from './repository.js';

export function recursosRepository(store: JsonStore) {
  return new JsonRepository(store, 'recursos');
}
