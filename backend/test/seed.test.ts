import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { User } from '@supabase/supabase-js';
import { seed } from '../src/seed.js';
import { fixture } from './helpers.js';

function authUser(role = 'agente'): User {
  return {
    id: 'auth-agente', email: 'agente@institucion.edu', aud: 'authenticated',
    app_metadata: { role }, user_metadata: { nombre: 'Ana', apellidos: 'López', tipo_usuario: 'docente' },
    created_at: new Date().toISOString(),
  };
}

test('seed crea el catálogo previsto y puede repetirse sin duplicados ni reiniciar stock', async (t) => {
  const { directory, store } = await fixture(t);
  assert.deepEqual(await seed(store), { categorias: 8, recursos: 6, usuarios: 0, avisos: [] });
  assert.equal(store.read('usuarios').length, 0);
  assert.deepEqual(store.read('recursos').filter((r) => r.tipo === 'equipo').map((r) => r.cantidad_total), [5, 3, 4]);
  assert.equal(store.read('recursos').filter((r) => r.tipo === 'espacio').length, 3);
  for (const resource of store.read('recursos')) {
    assert.ok(store.read('categorias').some((c) => c.id === resource.id_categoria && c.tipo === resource.tipo));
  }
  await store.mutate('recursos', (rows) => {
    rows.find((row) => row.tipo === 'equipo')!.cantidad_disponible = 2;
    rows[0]!.nombre = 'Auditorio editado';
  });
  await store.mutate('categorias', (rows) => { rows[0]!.activo = false; });
  const resources = await readFile(join(directory, 'recursos.json'), 'utf8');
  const categories = await readFile(join(directory, 'categorias.json'), 'utf8');
  assert.deepEqual(await seed(store), { categorias: 0, recursos: 0, usuarios: 0, avisos: [] });
  assert.equal(await readFile(join(directory, 'recursos.json'), 'utf8'), resources);
  assert.equal(await readFile(join(directory, 'categorias.json'), 'utf8'), categories);
});

test('seed solo agrega perfiles existentes en Auth con el rol requerido y no los sobrescribe', async (t) => {
  const { store } = await fixture(t);
  const options = {
    accounts: [{ email: 'agente@institucion.edu', role: 'agente' as const }],
    findAuthUser: async () => authUser(),
  };
  assert.equal((await seed(store, options)).usuarios, 1);
  assert.equal(store.read('usuarios')[0]?.auth_id, 'auth-agente');
  assert.equal(store.read('usuarios')[0]?.tipo_usuario, 'docente');
  await store.mutate('usuarios', (rows) => { rows[0]!.estado = 'inactivo'; });
  assert.equal((await seed(store, options)).usuarios, 0);
  assert.equal(store.read('usuarios')[0]?.estado, 'inactivo');
});

test('seed no inventa cuentas ni concede roles si Auth no los reconoce', async (t) => {
  const { store } = await fixture(t);
  const accounts = [{ email: 'agente@institucion.edu', role: 'agente' as const }];
  const missing = await seed(store, { accounts, findAuthUser: async () => undefined });
  assert.equal(missing.usuarios, 0);
  assert.match(missing.avisos[0]!, /No existe/);
  const wrongRole = await seed(store, { accounts, findAuthUser: async () => authUser('usuario') });
  assert.equal(wrongRole.usuarios, 0);
  assert.match(wrongRole.avisos[0]!, /no tiene ese rol/);
  assert.equal(store.read('usuarios').length, 0);
});

test('un fallo del proveedor Auth aborta antes de cambiar los datos', async (t) => {
  const { store } = await fixture(t);
  await assert.rejects(seed(store, {
    accounts: [{ email: 'agente@institucion.edu', role: 'agente' }],
    findAuthUser: async () => { throw new Error('Auth no disponible'); },
  }), /Auth no disponible/);
  assert.equal(store.read('categorias').length, 0);
  assert.equal(store.read('usuarios').length, 0);
  await assert.rejects(seed(store, {
    accounts: [
      { email: 'cuenta@institucion.edu', role: 'agente' },
      { email: 'CUENTA@institucion.edu', role: 'administrador' },
    ],
    findAuthUser: async () => authUser(),
  }), /deben ser diferentes/);
});
