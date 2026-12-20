import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renew, claimAgents } from '../src/scheduler.js';
test('local owner and cloud share a cooldown, expired owner can be replaced', async () => {
  const rows = new Map();
  const store: any = {
    collection: () => ({ doc: (key: string) => key }),
    runTransaction: (fn: any) =>
      fn({
        get: (k: string) => ({
          exists: rows.has(k),
          get: (field: string) => rows.get(k)?.[field],
        }),
        set: (k: string, v: unknown) => rows.set(k, v),
      }),
  };
  assert.equal(await renew(store, 'mac'), true);
  assert.equal(await renew(store, 'second'), false);
  assert.equal(await claimAgents(store), true);
  assert.equal(await claimAgents(store), false);
  rows.get('localWorker').until = 0;
  assert.equal(await renew(store, 'second'), true);
});
