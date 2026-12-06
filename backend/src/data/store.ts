import { randomUUID } from 'node:crypto';
import { mkdir, readFile, open, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { resolveDataDir } from '../config/paths.js';
import { collectionSchemas, collections } from '../types/domain.js';
import type { Collection, CollectionData, DeepReadonly } from '../types/domain.js';

function freeze<T>(value: T): DeepReadonly<T> {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value as DeepReadonly<T>;
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

export class StoreError extends Error {
  constructor(public readonly collection: Collection, message: string, cause?: unknown) {
    super(`${collection}: ${message}`, { cause });
    this.name = 'StoreError';
  }
}

/** Un único proceso escritor por DATA_DIR. Las lecturas devuelven snapshots inmutables. */
export class JsonStore {
  private readonly cache = new Map<Collection, readonly unknown[]>();
  private queue: Promise<void> = Promise.resolve();

  private constructor(public readonly directory: string) {}

  static async open(directory = resolveDataDir()): Promise<JsonStore> {
    const store = new JsonStore(directory);
    await mkdir(directory, { recursive: true });
    for (const collection of collections) {
      let data: unknown;
      try {
        data = JSON.parse(await readFile(store.filename(collection), 'utf8')) as unknown;
      } catch (error) {
        if (!isMissing(error)) throw new StoreError(collection, 'No se pudo leer el archivo JSON; no se modificó.', error);
        data = [];
        await store.persist(collection, []);
      }
      store.cache.set(collection, freeze(store.validate(collection, data)));
    }
    return store;
  }

  read<K extends Collection>(collection: K): DeepReadonly<CollectionData[K][]> {
    return this.cache.get(collection) as DeepReadonly<CollectionData[K][]>;
  }

  /** La comprobación de conflictos debe realizarse dentro del callback, nunca antes. */
  mutate<K extends Collection, T>(
    collection: K,
    fn: (draft: CollectionData[K][]) => T | Promise<T>,
    onFailure?: (error: unknown) => void | Promise<void>,
  ): Promise<T> {
    const operation = this.queue.then(async () => {
      try {
        const draft = structuredClone(this.read(collection)) as unknown as CollectionData[K][];
        const result = await fn(draft);
        // parse crea un snapshot nuevo: el callback no conserva referencias a la caché.
        const validated = this.validate(collection, draft);
        await this.persist(collection, validated);
        this.cache.set(collection, freeze(validated));
        return result;
      } catch (error) {
        // Compensar Auth antes de liberar la cola para otra escritura institucional.
        await onFailure?.(error);
        throw error;
      }
    });
    // Un error no bloquea las escrituras posteriores, incluso de otras colecciones.
    this.queue = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private validate<K extends Collection>(collection: K, data: unknown): CollectionData[K][] {
    const parsed = collectionSchemas[collection].safeParse(data);
    if (!parsed.success) throw new StoreError(collection, 'La colección no cumple su esquema.', parsed.error);
    const rows = parsed.data as CollectionData[K][];
    if (new Set(rows.map((row) => row.id)).size !== rows.length) {
      throw new StoreError(collection, 'La colección contiene identificadores duplicados.');
    }
    return rows;
  }

  private filename(collection: Collection): string {
    return join(this.directory, `${collection}.json`);
  }

  private async persist(collection: Collection, rows: readonly unknown[]): Promise<void> {
    const temporary = join(this.directory, `.${collection}.${randomUUID()}.tmp`);
    try {
      const file = await open(temporary, 'wx', 0o600);
      try {
        await file.writeFile(`${JSON.stringify(rows, null, 2)}\n`, 'utf8');
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporary, this.filename(collection));
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw new StoreError(collection, 'No se pudo guardar; se conserva el snapshot anterior.', error);
    }
  }
}
