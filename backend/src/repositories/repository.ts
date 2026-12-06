import type { JsonStore } from '../data/store.js';
import type { Collection, CollectionData, DeepReadonly } from '../types/domain.js';

export class JsonRepository<K extends Collection> {
  constructor(private readonly store: JsonStore, public readonly collection: K) {}

  list(): DeepReadonly<CollectionData[K][]> {
    return this.store.read(this.collection);
  }

  findById(id: string): DeepReadonly<CollectionData[K]> | undefined {
    return this.list().find((row) => row.id === id);
  }

  mutate<T>(fn: (rows: CollectionData[K][]) => T | Promise<T>): Promise<T> {
    return this.store.mutate(this.collection, fn);
  }

  insert(record: CollectionData[K]): Promise<CollectionData[K]> {
    // Desvincular los argumentos antes de esperar el mutex.
    const candidate = structuredClone(record);
    return this.mutate((rows) => {
      if (rows.some((row) => row.id === candidate.id)) {
        throw new Error(`Ya existe el identificador en ${this.collection}.`);
      }
      rows.push(candidate);
      return structuredClone(candidate);
    });
  }

  update(id: string, fn: (record: CollectionData[K]) => void): Promise<CollectionData[K]> {
    return this.mutate((rows) => {
      const record = rows.find((row) => row.id === id);
      if (!record) throw new Error(`Registro no encontrado en ${this.collection}.`);
      fn(record);
      if (record.id !== id) throw new Error('No se permite cambiar el identificador.');
      return structuredClone(record);
    });
  }
}
