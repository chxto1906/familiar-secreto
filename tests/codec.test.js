import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodePayload, decodePayload } from '../js/codec.js';

test('round-trips accents, ñ and emoji', () => {
  const data = { g: 'Begoña 🎅', r: 'José Ignacio', e: 'Navidad Pérez', b: '$20.000', d: '2026-12-24' };
  assert.deepEqual(decodePayload(encodePayload(data)), data);
});

test('the encoded text does not reveal the names', () => {
  const token = encodePayload({ g: 'Ana', r: 'Pedro' });
  assert.ok(!token.includes('Pedro'));
  assert.ok(!atob(token.slice(3).replace(/-/g, '+').replace(/_/g, '/')).includes('Pedro'));
});

test('is URL safe', () => {
  const token = encodePayload({ g: 'Ana', r: '???>>>~~~ ÿÿÿ' });
  assert.match(token, /^[A-Za-z0-9._-]+$/);
});

test('returns null for garbage or tampered input', () => {
  assert.equal(decodePayload(''), null);
  assert.equal(decodePayload('hello'), null);
  assert.equal(decodePayload('v1.@@@'), null);
  assert.equal(decodePayload(encodePayload({ g: 'Ana' }).slice(0, -4)), null);
});
