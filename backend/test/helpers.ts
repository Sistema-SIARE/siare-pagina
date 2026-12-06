import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { JsonStore } from '../src/data/store.js';

export async function fixture(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), 'siare-backend-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = await JsonStore.open(directory);
  return { directory, store };
}
