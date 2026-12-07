import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiFixture } from './helpers.js';

test('el permiso de catálogo se verifica en Auth y no concede gestión de usuarios o reportes', async t => {
  const base = await apiFixture(t);
  assert.equal((await base.request('/admin/resources', 'GET', undefined, 'agente')).status, 403);
  const identity = base.identities.get('agente')!;
  identity.app_metadata.can_manage_catalog = true;
  assert.equal((await base.request('/admin/resources', 'GET', undefined, 'agente')).status, 200);
  assert.equal((await base.request('/admin/categories', 'GET', undefined, 'agente')).status, 200);
  assert.equal((await base.request('/admin/users', 'GET', undefined, 'agente')).status, 403);
  assert.equal((await base.request('/admin/stats', 'GET', undefined, 'agente')).status, 403);
  const result = await base.request('/admin/categories', 'POST', {nombre:'Equipo autorizado',tipo:'equipo'}, 'agente');
  assert.equal(result.status, 201);
  identity.app_metadata.can_manage_catalog = false;
  assert.equal((await base.request('/admin/categories', 'POST', {nombre:'Sin permiso',tipo:'equipo'}, 'agente')).status, 403);
});
