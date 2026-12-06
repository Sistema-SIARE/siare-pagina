import type { JsonStore } from '../data/store.js';
import { JsonRepository } from './repository.js';

export function usuariosRepository(store: JsonStore) {
  return new JsonRepository(store, 'usuarios');
}
