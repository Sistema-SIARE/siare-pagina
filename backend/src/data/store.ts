import { randomUUID } from 'node:crypto';
import { mkdir, readFile, open, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { resolveDataDir } from '../config/paths.js';
import { collectionSchemas, collections } from '../types/domain.js';
import type { Collection, CollectionData, DeepReadonly } from '../types/domain.js';
import { z } from 'zod';

export type TransactionData<K extends Collection> = { [P in K]: CollectionData[P][] };
type Snapshots = Partial<Record<Collection, unknown[]>>;
const journalSchema = z.strictObject({ version: z.literal(1), state: z.enum(['prepared', 'committed']),
  before: z.record(z.string(), z.unknown()), after: z.record(z.string(), z.unknown()) });

export class StoreRecoveryError extends Error {
  constructor() { super('La persistencia necesita recuperación antes de aceptar nuevas operaciones.'); }
}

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
  private recoveryRequired = false;
  private journalPending = false;

  private constructor(public readonly directory: string) {}

  isHealthy(): boolean { return !this.recoveryRequired; }
  async drain(): Promise<void> { await this.queue; }

  static async open(directory = resolveDataDir()): Promise<JsonStore> {
    const store = new JsonStore(directory);
    await mkdir(directory, { recursive: true });
    await store.recover();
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
    if (this.recoveryRequired) throw new StoreRecoveryError();
    return this.cache.get(collection) as DeepReadonly<CollectionData[K][]>;
  }

  /** La comprobación de conflictos debe realizarse dentro del callback, nunca antes. */
  mutate<K extends Collection, T>(
    collection: K,
    fn: (draft: CollectionData[K][]) => T | Promise<T>,
    onFailure?: (error: unknown) => void | Promise<void>,
  ): Promise<T> {
    const operation = this.queue.then(async () => {
      await this.ensureWritable();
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

  /** Transacción local con diario recuperable; nunca anidar mutaciones en su callback. */
  transaction<K extends Collection, T>(targets: readonly K[], fn: (draft: TransactionData<K>) => T | Promise<T>,
    onFailure?: (error: unknown) => void | Promise<void>): Promise<T> {
    const operation = this.queue.then(async () => {
      try {
        await this.ensureWritable();
        return await this.commitTransaction(targets, fn);
      } catch (error) {
        await onFailure?.(error);
        throw error;
      }
    });
    this.queue = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private async commitTransaction<K extends Collection, T>(targets: readonly K[], fn: (draft: TransactionData<K>) => T | Promise<T>): Promise<T> {
    const keys = [...new Set(targets)];
    if (!keys.length || keys.some((key) => !collections.includes(key))) throw new Error('Colecciones de transacción inválidas.');
    const before: Snapshots = {};
    for (const key of keys) before[key] = structuredClone(this.read(key)) as unknown as unknown[];
    const draft = structuredClone(before) as TransactionData<K>;
    const result = await fn(draft);
    const after: Snapshots = {};
    for (const key of keys) after[key] = this.validate(key, draft[key]);
    const journal = { version: 1 as const, state: 'prepared' as 'prepared' | 'committed', before, after };
    // Hasta que el marcador committed se guarde, un reinicio restaura todos los before.
    await this.writeJson('.transaction.json', journal);
    this.journalPending = true;
    try {
      for (const key of keys) await this.persist(key, after[key]!);
      await this.writeJson('.transaction.json', { ...journal, state: 'committed' });
    } catch (error) {
      try {
        for (const key of keys) await this.persist(key, before[key]!);
        await this.clearJournal();
      } catch {
        this.recoveryRequired = true;
        throw new StoreRecoveryError();
      }
      throw error;
    }
    // Publicar las colecciones a la vez, sin await entre snapshots.
    for (const key of keys) this.cache.set(key, freeze(after[key]!));
    // Si no se puede limpiar, la próxima escritura lo intentará antes de modificar nada.
    await this.clearJournal().catch(() => undefined);
    return result;
  }

  private async clearJournal(): Promise<void> {
    await unlink(join(this.directory, '.transaction.json')).catch((error: unknown) => { if (!isMissing(error)) throw error; });
    this.journalPending = false;
  }

  private async ensureWritable(): Promise<void> {
    if (this.recoveryRequired) throw new StoreRecoveryError();
    if (this.journalPending) {
      try { await this.clearJournal(); } catch { throw new StoreRecoveryError(); }
    }
  }

  private async recover(): Promise<void> {
    let raw: unknown;
    try { raw = JSON.parse(await readFile(join(this.directory, '.transaction.json'), 'utf8')) as unknown; }
    catch (error) { if (isMissing(error)) return; throw new StoreRecoveryError(); }
    const journal = journalSchema.safeParse(raw);
    if (!journal.success) throw new StoreRecoveryError();
    const keys = Object.keys(journal.data.before);
    if (!keys.length || keys.length !== Object.keys(journal.data.after).length ||
      keys.some((key) => !collections.includes(key as Collection) || !(key in journal.data.after))) throw new StoreRecoveryError();
    // Validar ambos snapshots completos antes de restaurar cualquier archivo.
    const snapshots: Snapshots = {};
    for (const rawKey of keys) {
      const key = rawKey as Collection;
      const before = this.validate(key, journal.data.before[key]);
      const after = this.validate(key, journal.data.after[key]);
      snapshots[key] = journal.data.state === 'committed' ? after : before;
    }
    for (const key of keys as Collection[]) await this.persist(key, snapshots[key]!);
    await this.clearJournal();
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
    try { await this.writeJson(`${collection}.json`, rows); }
    catch (error) { throw new StoreError(collection, 'No se pudo guardar; se conserva el snapshot anterior.', error); }
  }

  private async writeJson(filename: string, data: unknown): Promise<void> {
    const temporary = join(this.directory, `.${filename}.${randomUUID()}.tmp`);
    try {
      const file = await open(temporary, 'wx', 0o600);
      try {
        await file.writeFile(`${JSON.stringify(data, null, 2)}\n`, 'utf8');
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporary, join(this.directory, filename));
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
  }
}
