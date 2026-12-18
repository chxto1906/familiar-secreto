import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodePayload, decodePayload } from '../js/codec.js';

const LEGACY_V1_TOKEN =
  'v1.uQ4IbxdLBlAXUSQNE0dYTUhMW1QlEQgXGNy966ZcQyMIGgAFE0lTV1NAU1ZDGAxDTEtAU1QUwK--pkpDCUtWS1NCH0VIUkBIRlsYEw';

test('round-trips accents, ñ and emoji', () => {
  const data = { g: 'Begoña 🎅', r: 'José Ignacio', h: 'ama el café, llega tarde', e: 'Navidad Pérez', b: '$20.000', d: '2026-12-24' };
  assert.deepEqual(decodePayload(encodePayload(data)), data);
});

test('omits empty fields', () => {
  assert.deepEqual(decodePayload(encodePayload({ g: 'Ana', r: 'Luis', h: undefined })), { g: 'Ana', r: 'Luis' });
});

test('links already sent with the v1 format keep working', () => {
  assert.deepEqual(decodePayload(LEGACY_V1_TOKEN), { g: 'Ana', r: 'Luis', e: 'Navidad 2026', b: '$20.000', d: '2026-12-24' });
});

test('the compact format is much shorter than v1', () => {
  const data = { g: 'Ana', r: 'Luis', h: 'ama el asado, cuenta chistes malos' };
  const v1Length = 3 + Math.ceil(((4 + JSON.stringify(data).length) * 4) / 3);
  assert.ok(encodePayload(data).length <= v1Length - 25, `got ${encodePayload(data).length}, v1 ${v1Length}`);
});

test('the encoded text does not reveal the names', () => {
  const token = encodePayload({ g: 'Ana', r: 'Pedro' });
  assert.ok(!token.includes('Pedro'));
  const body = token.slice(token.indexOf('.') + 1);
  assert.ok(!atob(body.replace(/-/g, '+').replace(/_/g, '/')).includes('Pedro'));
});

test('is URL safe', () => {
  const token = encodePayload({ g: 'Ana', r: '???>>>~~~ ÿÿÿ' });
  assert.match(token, /^[A-Za-z0-9._-]+$/);
});

test('returns null for garbage or tampered input', () => {
  assert.equal(decodePayload(''), null);
  assert.equal(decodePayload('hello'), null);
  assert.equal(decodePayload('v1.@@@'), null);
  assert.equal(decodePayload('2.@@@'), null);
  assert.equal(decodePayload(encodePayload({ g: 'Ana', r: 'Luis' }).slice(0, -3)), null);
  assert.equal(decodePayload(LEGACY_V1_TOKEN.slice(0, -4)), null);
});
