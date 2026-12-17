import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDb, saveDb, createSorteo, duplicateSorteo, STORAGE_KEY, LEGACY_KEY } from '../js/store.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    has: (key) => data.has(key),
  };
}

test('starts with no sorteos', () => {
  assert.deepEqual(loadDb(memoryStorage()), { currentId: null, sorteos: [] });
});

test('keeps several independent sorteos and round-trips them', () => {
  const storage = memoryStorage();
  const a = createSorteo('Familia materna');
  const b = createSorteo('Familia paterna');
  a.families.push({ id: 'f1', name: 'Pérez', styleIndex: 0 });
  saveDb({ currentId: b.id, sorteos: [a, b] }, storage);

  const db = loadDb(storage);
  assert.equal(db.sorteos.length, 2);
  assert.equal(db.currentId, b.id);
  assert.deepEqual(db.sorteos.map((s) => s.event.name), ['Familia materna', 'Familia paterna']);
  assert.equal(db.sorteos[0].families.length, 1);
  assert.equal(db.sorteos[1].families.length, 0, 'sorteos do not share families');
});

test('createSorteo gives unique ids and a fresh event', () => {
  const a = createSorteo();
  const b = createSorteo();
  assert.notEqual(a.id, b.id);
  assert.equal(a.step, 'event');
  assert.equal(a.draw, null);
  assert.equal(a.event.countryCode, '56');
});

test('migrates the previous single-sorteo format without losing data', () => {
  const legacy = {
    step: 'send',
    event: { name: 'Navidad 2026', budget: '$20.000', date: '2026-12-24', note: '', countryCode: '54' },
    families: [{ id: 'f1', name: 'Pérez', styleIndex: 0 }],
    participants: [{ id: 'a', name: 'Ana', familyId: 'f1', kind: 'adult', phone: '912345678' }],
    draw: { createdAt: '2026-12-01', assignments: [], sent: {} },
  };
  const storage = memoryStorage({ [LEGACY_KEY]: JSON.stringify(legacy) });

  const db = loadDb(storage);
  assert.equal(db.sorteos.length, 1);
  const [migrated] = db.sorteos;
  assert.equal(db.currentId, migrated.id);
  assert.ok(migrated.id);
  assert.equal(migrated.event.name, 'Navidad 2026');
  assert.equal(migrated.event.countryCode, '54');
  assert.deepEqual(migrated.participants, legacy.participants);
  assert.deepEqual(migrated.draw, legacy.draw);
  assert.equal(migrated.step, 'send');
  assert.ok(storage.has(STORAGE_KEY), 'migration is persisted in the new format');
  assert.ok(!storage.has(LEGACY_KEY), 'the old key is cleaned up');
});

test('recovers from corrupted storage', () => {
  assert.deepEqual(loadDb(memoryStorage({ [STORAGE_KEY]: '{not json' })), { currentId: null, sorteos: [] });
});

test('drops a currentId that points to a missing sorteo', () => {
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ currentId: 'ghost', sorteos: [] }) });
  assert.equal(loadDb(storage).currentId, null);
});

test('duplicateSorteo copies families and people but not the draw', () => {
  const source = createSorteo('Navidad 2026');
  source.event.budget = '$20.000';
  source.families.push({ id: 'f1', name: 'Pérez', styleIndex: 2 }, { id: 'f2', name: 'Soto', styleIndex: 1 });
  source.participants.push(
    { id: 'ana', name: 'Ana', familyId: 'f1', kind: 'adult', phone: '912345678', guardianId: '' },
    { id: 'tomi', name: 'Tomi', familyId: 'f1', kind: 'kid', phone: '', guardianId: 'ana' },
    { id: 'luis', name: 'Luis', familyId: 'f2', kind: 'adult', phone: '911112222', guardianId: '' },
  );
  source.draw = { createdAt: 'x', assignments: [{ giverId: 'ana', receiverId: 'luis' }], sent: { 1: true } };
  source.step = 'send';
  const before = JSON.stringify(source);

  const copy = duplicateSorteo(source);

  assert.notEqual(copy.id, source.id);
  assert.equal(copy.event.name, 'Navidad 2026 (copia)');
  assert.equal(copy.event.budget, '$20.000');
  assert.equal(copy.draw, null, 'results are never copied');
  assert.equal(copy.step, 'families');
  assert.deepEqual(copy.families.map((f) => [f.name, f.styleIndex]), [['Pérez', 2], ['Soto', 1]]);
  assert.deepEqual(copy.participants.map((p) => [p.name, p.kind, p.phone]), [
    ['Ana', 'adult', '912345678'],
    ['Tomi', 'kid', ''],
    ['Luis', 'adult', '911112222'],
  ]);

  const byName = Object.fromEntries(copy.participants.map((p) => [p.name, p]));
  const famName = (id) => copy.families.find((f) => f.id === id).name;
  assert.equal(famName(byName.Ana.familyId), 'Pérez');
  assert.equal(famName(byName.Luis.familyId), 'Soto');
  assert.equal(byName.Tomi.guardianId, byName.Ana.id, 'the kid keeps their guardian inside the copy');
  assert.ok(!copy.participants.some((p) => ['ana', 'tomi', 'luis'].includes(p.id)), 'fresh ids');

  copy.participants[0].name = 'Changed';
  assert.equal(JSON.stringify(source), before, 'the original sorteo is untouched');
});
