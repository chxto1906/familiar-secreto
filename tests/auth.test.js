import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasAdmin, createAdmin, verifyAdmin, resetAdmin, AuthError, AUTH_KEY } from '../js/auth.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

test('there is no admin until one is created', async () => {
  const storage = memoryStorage();
  assert.equal(hasAdmin(storage), false);
  await createAdmin('Henry', 'clave-secreta', storage);
  assert.equal(hasAdmin(storage), true);
});

test('accepts the right credentials and rejects wrong ones', async () => {
  const storage = memoryStorage();
  await createAdmin('Henry', 'clave-secreta', storage);
  assert.equal(await verifyAdmin('Henry', 'clave-secreta', storage), true);
  assert.equal(await verifyAdmin('  henry ', 'clave-secreta', storage), true, 'username ignores case and spaces');
  assert.equal(await verifyAdmin('Henry', 'Clave-secreta', storage), false, 'password is case sensitive');
  assert.equal(await verifyAdmin('Otro', 'clave-secreta', storage), false);
  assert.equal(await verifyAdmin('Henry', '', storage), false);
});

test('never stores the password in plain text', async () => {
  const storage = memoryStorage();
  await createAdmin('Henry', 'clave-secreta', storage);
  const stored = storage.getItem(AUTH_KEY);
  assert.ok(!stored.includes('clave-secreta'));
  const record = JSON.parse(stored);
  assert.ok(record.salt && record.hash && record.iterations >= 100000);
});

test('two admins with the same password get different hashes (random salt)', async () => {
  const a = memoryStorage();
  const b = memoryStorage();
  await createAdmin('Henry', 'clave-secreta', a);
  await createAdmin('Henry', 'clave-secreta', b);
  assert.notEqual(JSON.parse(a.getItem(AUTH_KEY)).hash, JSON.parse(b.getItem(AUTH_KEY)).hash);
});

test('validates username and password length', async () => {
  const storage = memoryStorage();
  await assert.rejects(createAdmin('ab', 'clave-secreta', storage), (e) => e instanceof AuthError && e.code === 'USERNAME_SHORT');
  await assert.rejects(createAdmin('Henry', '12345', storage), (e) => e instanceof AuthError && e.code === 'PASSWORD_SHORT');
  assert.equal(hasAdmin(storage), false);
});

test('refuses to overwrite an existing admin', async () => {
  const storage = memoryStorage();
  await createAdmin('Henry', 'clave-secreta', storage);
  await assert.rejects(createAdmin('Intruso', 'otra-clave', storage), (e) => e instanceof AuthError && e.code === 'ADMIN_EXISTS');
  assert.equal(await verifyAdmin('Henry', 'clave-secreta', storage), true);
});

test('resetAdmin removes the admin and every listed data key', async () => {
  const storage = memoryStorage();
  await createAdmin('Henry', 'clave-secreta', storage);
  storage.setItem('familiar-secreto:v2', '{"sorteos":[]}');
  resetAdmin(storage, ['familiar-secreto:v2']);
  assert.equal(hasAdmin(storage), false);
  assert.equal(storage.getItem('familiar-secreto:v2'), null);
});
