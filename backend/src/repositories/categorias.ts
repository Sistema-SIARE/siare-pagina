import type { JsonStore } from '../data/store.js';
import { JsonRepository } from './repository.js';

export function categoriasRepository(store: JsonStore) {
  return new JsonRepository(store, 'categorias');
}
