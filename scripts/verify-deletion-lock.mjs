import assert from 'node:assert/strict';
import { withSessionDeletionReservations } from '../lib/deletion-lock.js';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

function reservationHost(overrides = {}) {
  const events = [];
  const callbacks = {
    async reserve(id) {
      events.push(`reserve:${id}`);
      if (overrides.busy?.includes(id)) {
        const error = new Error('already owned');
        error.name = 'SessionAlreadyOwnedError';
        throw error;
      }
      if (overrides.reserveError) throw overrides.reserveError;
      return {
        release: async () => {
          events.push(`release:${id}`);
          if (overrides.releaseError) throw overrides.releaseError;
        }
      };
    }
  };
  return { events, callbacks };
}

console.log('deletion lock: public reservation lifecycle');

await test('reserves each unique member once, before work, and releases in reverse order', async () => {
  const { events, callbacks } = reservationHost();
  const persistence = { reserveDeletion: id => callbacks.reserve(id) };
  const result = await withSessionDeletionReservations(persistence, ['root', 'child', 'root'], async ids => {
    events.push('work');
    assert.deepEqual(ids, ['root', 'child']);
    return 42;
  });
  assert.equal(result, 42);
  assert.deepEqual(events, ['reserve:root', 'reserve:child', 'work', 'release:child', 'release:root']);
});

await test('releases all held locks when work throws', async () => {
  const { events, callbacks } = reservationHost();
  const persistence = { reserveDeletion: id => callbacks.reserve(id) };
  await assert.rejects(
    withSessionDeletionReservations(persistence, ['root', 'child'], async () => {
      events.push('work');
      throw new Error('move failed');
    }),
    /move failed/
  );
  assert.deepEqual(events, ['reserve:root', 'reserve:child', 'work', 'release:child', 'release:root']);
});

await test('releases already acquired locks when a later member becomes busy', async () => {
  const { events, callbacks } = reservationHost({ busy: ['child'] });
  const persistence = { reserveDeletion: id => callbacks.reserve(id) };
  let worked = false;
  await assert.rejects(
    withSessionDeletionReservations(persistence, ['root', 'child'], async () => { worked = true; }),
    error => error.code === 'session-active'
  );
  assert.equal(worked, false, 'work must not start after a partial reservation failure');
  assert.deepEqual(events, ['reserve:root', 'reserve:child', 'release:root']);
});

await test('maps an unsupported backend and a missing lock API to explicit errors', async () => {
  const unsupported = reservationHost({ reserveError: Object.assign(new Error('unsupported'), { code: 'SESSION_DELETE_UNSUPPORTED' }) });
  await assert.rejects(
    withSessionDeletionReservations({ reserveDeletion: id => unsupported.callbacks.reserve(id) }, ['root'], async () => {}),
    error => error.code === 'unsupported-backend'
  );
  await assert.rejects(
    withSessionDeletionReservations({}, ['root'], async () => {}),
    error => error.code === 'unsupported-backend'
  );
});

await test('rejects an invalid reservation handle instead of leaking earlier locks', async () => {
  const events = [];
  const persistence = {
    async reserveDeletion(id) {
      events.push(`reserve:${id}`);
      if (id === 'root') return { async release() { events.push(`release:${id}`); } };
      return {};
    }
  };
  await assert.rejects(
    withSessionDeletionReservations(persistence, ['root', 'broken'], async () => { events.push('work'); }),
    error => error.code === 'lifecycle-check-failed'
  );
  assert.deepEqual(events, ['reserve:root', 'reserve:broken', 'release:root']);
});

await test('keeps a successful move successful if releasing a lock later reports an error', async () => {
  const { events, callbacks } = reservationHost({ releaseError: new Error('release failed') });
  const observed = [];
  const result = await withSessionDeletionReservations(
    { reserveDeletion: id => callbacks.reserve(id) },
    ['root'],
    async () => { events.push('work'); return 'moved'; },
    { onReleaseError: (id, error) => observed.push(`${id}:${error.message}`) }
  );
  assert.equal(result, 'moved');
  assert.deepEqual(events, ['reserve:root', 'work', 'release:root']);
  assert.deepEqual(observed, ['root:release failed']);
});

console.log(`deletion lock: ${passed} passed / 0 failed`);
