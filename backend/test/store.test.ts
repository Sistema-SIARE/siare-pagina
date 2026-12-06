import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { JsonStore, StoreError, StoreRecoveryError } from '../src/data/store.js';
import { categoriasRepository } from '../src/repositories/categorias.js';
import { prestamosRepository } from '../src/repositories/prestamos.js';
import { seed } from '../src/seed.js';
import { fixture } from './helpers.js';

test('crea las siete colecciones y conserva sus registros al reabrir', async (t) => {
  const { directory, store } = await fixture(t);
  assert.deepEqual((await readdir(directory)).sort(), [
    'auditoria.json', 'bloqueos.json', 'categorias.json', 'prestamos.json',
    'recursos.json', 'reservas.json', 'usuarios.json',
  ]);
  await categoriasRepository(store).insert({ id: 'sala', nombre: 'Sala', tipo: 'espacio', activo: true });
  const reopened = await JsonStore.open(directory);
  assert.equal(reopened.read('categorias')[0]?.nombre, 'Sala');
});

test('no sobrescribe un JSON corrupto ni acepta registros con esquema inválido', async (t) => {
  const { directory } = await fixture(t);
  const filename = join(directory, 'reservas.json');
  await writeFile(filename, '{corrupto');
  await assert.rejects(JsonStore.open(directory), StoreError);
  assert.equal(await readFile(filename, 'utf8'), '{corrupto');
  await writeFile(filename, JSON.stringify([{ id: 'incompleto' }]));
  await assert.rejects(JsonStore.open(directory), /no cumple su esquema/);
  assert.equal(await readFile(filename, 'utf8'), '[{"id":"incompleto"}]');
});

test('serializa solicitudes concurrentes y comprueba conflictos dentro del mutex', async (t) => {
  const { directory, store } = await fixture(t);
  const attempts = await Promise.allSettled(Array.from({ length: 20 }, () =>
    store.mutate('categorias', async (rows) => {
      if (rows.some((row) => row.id === 'unico')) throw new Error('Conflicto');
      await delay(2);
      rows.push({ id: 'unico', nombre: 'Único', tipo: 'espacio', activo: true });
    }),
  ));
  assert.equal(attempts.filter((attempt) => attempt.status === 'fulfilled').length, 1);
  assert.equal(attempts.filter((attempt) => attempt.status === 'rejected').length, 19);
  assert.equal(store.read('categorias').length, 1);
  assert.equal((await JsonStore.open(directory)).read('categorias').length, 1);
});

test('la cola cubre todas las colecciones y las lecturas no ven borradores', async (t) => {
  const { store } = await fixture(t);
  const order: string[] = [];
  await Promise.all([
    store.mutate('categorias', async (rows) => {
      order.push('inicio');
      rows.push({ id: 'sala', nombre: 'Sala', tipo: 'espacio', activo: true });
      assert.equal(store.read('categorias').length, 0);
      await delay(10);
      order.push('fin');
    }),
    store.mutate('auditoria', (rows) => {
      order.push('auditoria');
      assert.equal(store.read('categorias').length, 1);
      rows.push({ id: 'log', id_usuario: 'admin', accion: 'prueba', entidad: 'categoria',
        id_entidad: 'sala', detalle: {}, created_at: new Date().toISOString() });
    }),
  ]);
  assert.deepEqual(order, ['inicio', 'fin', 'auditoria']);
});

test('un callback fallido o datos inválidos conservan memoria y disco; la cola continúa', async (t) => {
  const { directory, store } = await fixture(t);
  await seed(store);
  const before = await readFile(join(directory, 'recursos.json'), 'utf8');
  const snapshot = store.read('recursos');
  await assert.rejects(store.mutate('recursos', (rows) => {
    rows[0]!.nombre = 'No debe guardarse';
    throw new Error('Abortar');
  }), /Abortar/);
  await assert.rejects(store.mutate('recursos', (rows) => {
    rows[0]!.cantidad_disponible = 99;
  }), /no cumple su esquema/);
  assert.strictEqual(store.read('recursos'), snapshot);
  assert.equal(await readFile(join(directory, 'recursos.json'), 'utf8'), before);
  await store.mutate('recursos', (rows) => { rows[0]!.nombre = 'Actualizado'; });
  assert.equal(store.read('recursos')[0]?.nombre, 'Actualizado');
  assert.equal((await readdir(directory)).filter((file) => file.endsWith('.tmp')).length, 0);
});

test('un error real de disco no publica cambios en caché ni bloquea la cola', async (t) => {
  const { directory, store } = await fixture(t);
  const filename = join(directory, 'categorias.json');
  const original = await readFile(filename, 'utf8');
  // Un directorio en el destino impide el rename atómico, también en Windows.
  const backup = join(directory, 'categorias.backup');
  await rename(filename, backup);
  await mkdir(filename);
  await assert.rejects(store.mutate('categorias', (rows) => {
    rows.push({ id: 'sala', nombre: 'Sala', tipo: 'espacio', activo: true });
  }), /No se pudo guardar/);
  assert.equal(store.read('categorias').length, 0);
  assert.equal(await readFile(backup, 'utf8'), original);
  // Restaurar con rename evita borrar recursivamente cualquier archivo.
  await rename(filename, join(directory, 'destino-inaccesible'));
  await rename(backup, filename);
  await categoriasRepository(store).insert({ id: 'sala', nombre: 'Sala', tipo: 'espacio', activo: true });
  assert.equal(store.read('categorias').length, 1);
  assert.equal((await readdir(directory)).filter((file) => file.endsWith('.tmp')).length, 0);
});

test('snapshots y datos anidados son inmutables y no se copian al leer', async (t) => {
  const { store } = await fixture(t);
  const timestamp = new Date().toISOString();
  await prestamosRepository(store).insert({
    id: 'prestamo', id_usuario: 'usuario', id_agente: null, motivo: 'Exposición',
    fecha_salida: timestamp, fecha_devolucion_esperada: new Date(Date.now() + 3600000).toISOString(),
    fecha_devolucion_real: null, receptor_nombre: null, receptor_matricula: null, receptor_correo: null,
    items: [{ id_recurso: 'proyector', cantidad: 1 }], estado: 'pendiente', condicion_devolucion: null,
    observaciones_devolucion: null, motivo_rechazo: null, created_at: timestamp, updated_at: timestamp,
  });
  const snapshot = store.read('prestamos');
  assert.strictEqual(snapshot, store.read('prestamos'));
  assert.throws(() => Object.assign(snapshot[0]!.items[0]!, { cantidad: 99 }), TypeError);
  assert.equal(snapshot[0]?.items[0]?.cantidad, 1);
  const returned = await store.mutate('prestamos', (rows) => rows[0]!);
  returned.items[0]!.cantidad = 22;
  assert.equal(store.read('prestamos')[0]?.items[0]?.cantidad, 1);
});

test('repositorios rechazan ids duplicados y el cambio de id', async (t) => {
  const { store } = await fixture(t);
  const repository = categoriasRepository(store);
  const category = { id: 'sala', nombre: 'Sala', tipo: 'espacio' as const, activo: true };
  await repository.insert(category);
  category.nombre = 'Cambio externo';
  assert.equal(repository.findById('sala')?.nombre, 'Sala');
  await assert.rejects(repository.insert(category), /Ya existe/);
  await assert.rejects(repository.update('sala', (row) => { row.id = 'otro'; }), /identificador/);
  await assert.rejects(repository.update('no-existe', () => undefined), /no encontrado/);
  await assert.rejects(store.mutate('categorias', (rows) => { rows.push({ ...rows[0]! }); }), /duplicados/);
  await repository.update('sala', (row) => { row.activo = false; });
  assert.equal(repository.findById('sala')?.activo, false);
});

test('los temporales incompletos no sustituyen a la colección válida al reiniciar', async (t) => {
  const { directory, store } = await fixture(t);
  await categoriasRepository(store).insert({ id: 'sala', nombre: 'Sala', tipo: 'espacio', activo: true });
  const temporary = join(directory, '.categorias.interrumpido.tmp');
  await writeFile(temporary, '[{"id":');
  assert.equal((await JsonStore.open(directory)).read('categorias')[0]?.id, 'sala');
  await unlink(temporary);
});

test('una transacción publica y conserva todas las colecciones y elimina su diario', async (t) => {
  const { directory, store } = await fixture(t);
  await seed(store);
  await store.transaction(['recursos', 'categorias'], (draft) => {
    draft.recursos[0]!.nombre = 'Auditorio nuevo';
    draft.categorias[0]!.nombre = 'Categoría nueva';
    assert.notEqual(store.read('recursos')[0]!.nombre, 'Auditorio nuevo');
  });
  const reopened = await JsonStore.open(directory);
  assert.equal(reopened.read('recursos')[0]?.nombre, 'Auditorio nuevo');
  assert.equal(reopened.read('categorias')[0]?.nombre, 'Categoría nueva');
  assert.ok(!(await readdir(directory)).some((name) => name === '.transaction.json' || name.endsWith('.tmp')));
});

test('fallos del callback o de validación no guardan ninguna parte de una transacción', async (t) => {
  const { directory, store } = await fixture(t);
  await seed(store);
  const before = await readFile(join(directory, 'categorias.json'), 'utf8');
  await assert.rejects(store.transaction(['recursos', 'categorias'], (draft) => {
    draft.categorias[0]!.nombre = 'No guardar';
    draft.recursos[0]!.cantidad_disponible = 99;
  }), /no cumple su esquema/);
  await assert.rejects(store.transaction(['categorias'], (draft) => {
    draft.categorias[0]!.nombre = 'Tampoco guardar';
    throw new Error('Abortar');
  }), /Abortar/);
  assert.equal(await readFile(join(directory, 'categorias.json'), 'utf8'), before);
  assert.notEqual(store.read('categorias')[0]!.nombre, 'No guardar');
  assert.ok(!(await readdir(directory)).includes('.transaction.json'));
});

for (const state of ['prepared', 'committed'] as const) {
  test(`recuperación ${state}: resuelve una escritura interrumpida entre colecciones antes de cargar caché`, async (t) => {
    const { directory, store } = await fixture(t);
    await seed(store);
    const before = { recursos: structuredClone(store.read('recursos')), categorias: structuredClone(store.read('categorias')) };
    const after = JSON.parse(JSON.stringify(before)) as { recursos: { nombre: string }[]; categorias: { nombre: string }[] };
    after.recursos[0]!.nombre = 'Nombre confirmado';
    after.categorias[0]!.nombre = 'Categoría confirmada';
    await writeFile(join(directory, 'recursos.json'), JSON.stringify(after.recursos));
    // Categorías conserva before: representa el proceso interrumpido entre renames.
    await writeFile(join(directory, '.transaction.json'), JSON.stringify({ version: 1, state, before, after }));
    const recovered = await JsonStore.open(directory);
    assert.equal(recovered.read('recursos')[0]?.nombre, state === 'prepared' ? before.recursos[0]!.nombre : after.recursos[0]!.nombre);
    assert.equal(recovered.read('categorias')[0]?.nombre, state === 'prepared' ? before.categorias[0]!.nombre : after.categorias[0]!.nombre);
    assert.ok(!(await readdir(directory)).includes('.transaction.json'));
    await recovered.mutate('categorias', (rows) => { rows[0]!.nombre = 'Edición posterior'; });
    assert.equal((await JsonStore.open(directory)).read('categorias')[0]?.nombre, 'Edición posterior');
  });
}

test('un diario inválido no se aplica ni se elimina silenciosamente', async (t) => {
  const { directory, store } = await fixture(t);
  await seed(store);
  const original = await readFile(join(directory, 'recursos.json'), 'utf8');
  await writeFile(join(directory, '.transaction.json'), JSON.stringify({ version: 1, state: 'committed',
    before: { recursos: store.read('recursos'), categorias: store.read('categorias') },
    after: { recursos: store.read('recursos'), categorias: [{ id: 'inválido' }] } }));
  await assert.rejects(JsonStore.open(directory));
  assert.equal(await readFile(join(directory, 'recursos.json'), 'utf8'), original);
  assert.ok((await readdir(directory)).includes('.transaction.json'));
});

test('un fallo que impide rollback bloquea el store y el diario permite recuperar al reparar el disco', async (t) => {
  const { directory, store } = await fixture(t);
  await seed(store);
  const originalName = store.read('categorias')[0]!.nombre;
  const blocked = join(directory, 'recursos.json');
  await rename(blocked, join(directory, 'recursos.backup'));
  await mkdir(blocked);
  await assert.rejects(store.transaction(['categorias', 'recursos'], (draft) => {
    draft.categorias[0]!.nombre = 'Cambio incompleto';
    draft.recursos[0]!.nombre = 'Tampoco publicar';
  }), StoreRecoveryError);
  assert.throws(() => store.read('categorias'), StoreRecoveryError);
  await assert.rejects(store.mutate('categorias', () => undefined), StoreRecoveryError);
  assert.ok((await readdir(directory)).includes('.transaction.json'));
  await rename(blocked, join(directory, 'destino-bloqueado'));
  const recovered = await JsonStore.open(directory);
  assert.equal(recovered.read('categorias')[0]?.nombre, originalName);
  assert.notEqual(recovered.read('recursos')[0]?.nombre, 'Tampoco publicar');
  assert.ok(!(await readdir(directory)).includes('.transaction.json'));
});
