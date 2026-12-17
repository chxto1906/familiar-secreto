import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawAssignments, checkFeasibility, DrawError } from '../js/draw.js';

/** Deterministic PRNG (mulberry32) so failures are reproducible. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function people(spec) {
  // spec: { A: 3, B: 2 } -> participants grouped by family id
  const list = [];
  for (const [familyId, count] of Object.entries(spec)) {
    for (let i = 0; i < count; i++) list.push({ id: `${familyId}${i}`, familyId });
  }
  return list;
}

function assertValid(participants, assignments) {
  const byId = new Map(participants.map((p) => [p.id, p]));
  assert.equal(assignments.length, participants.length, 'everyone gives exactly once');
  const givers = new Set(assignments.map((a) => a.giverId));
  const receivers = new Set(assignments.map((a) => a.receiverId));
  assert.equal(givers.size, participants.length, 'no duplicate givers');
  assert.equal(receivers.size, participants.length, 'everyone receives exactly once');
  for (const { giverId, receiverId } of assignments) {
    assert.notEqual(giverId, receiverId, 'nobody draws themselves');
    assert.notEqual(
      byId.get(giverId).familyId,
      byId.get(receiverId).familyId,
      'nobody draws someone from their own family',
    );
  }
}

test('produces a valid assignment for many family shapes', () => {
  const shapes = [
    { A: 1, B: 1 },
    { A: 2, B: 2 },
    { A: 3, B: 2, C: 1 },
    { A: 4, B: 4 },
    { A: 5, B: 3, C: 2 },
    { A: 10, B: 10 },
    { A: 2, B: 2, C: 2, D: 2, E: 2, F: 2 },
    { A: 6, B: 1, C: 1, D: 1, E: 1, F: 1, G: 1 },
  ];
  for (const shape of shapes) {
    for (let seed = 1; seed <= 50; seed++) {
      const list = people(shape);
      assertValid(list, drawAssignments(list, { random: seeded(seed) }));
    }
  }
});

test('works with the default secure random source', () => {
  const list = people({ A: 3, B: 3, C: 2 });
  assertValid(list, drawAssignments(list));
});

test('is random: different runs produce different outcomes', () => {
  const list = people({ A: 2, B: 2, C: 2 });
  const outcomes = new Set();
  for (let seed = 1; seed <= 100; seed++) {
    const result = drawAssignments(list, { random: seeded(seed) });
    outcomes.add(result.map((a) => `${a.giverId}>${a.receiverId}`).sort().join(','));
  }
  assert.ok(outcomes.size > 5, `expected varied outcomes, got ${outcomes.size}`);
});

test('rejects fewer than two participants', () => {
  assert.throws(() => drawAssignments(people({ A: 1 })), (e) => e instanceof DrawError && e.code === 'TOO_FEW');
});

test('rejects a single family', () => {
  assert.throws(() => drawAssignments(people({ A: 4 })), (e) => e instanceof DrawError && e.code === 'ONE_FAMILY');
});

test('rejects a family larger than everyone else combined', () => {
  assert.throws(
    () => drawAssignments(people({ A: 4, B: 2, C: 1 })),
    (e) => e instanceof DrawError && e.code === 'INFEASIBLE',
  );
});

test('checkFeasibility explains the problem without throwing', () => {
  assert.deepEqual(checkFeasibility(people({ A: 3, B: 3 })), { ok: true });
  const bad = checkFeasibility(people({ A: 5, B: 2 }));
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'INFEASIBLE');
  assert.equal(bad.familyId, 'A');
  assert.equal(bad.missing, 3);
});
