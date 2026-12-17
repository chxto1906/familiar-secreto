import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, maskPhone } from '../js/phone.js';

test('prepends the default country code to local numbers', () => {
  assert.equal(normalizePhone('9 1234 5678', '56'), '56912345678');
  assert.equal(normalizePhone('09-1234-5678', '+56'), '56912345678');
});

test('keeps numbers that already carry an international prefix', () => {
  assert.equal(normalizePhone('+54 9 11 2345-6789', '56'), '5491123456789');
  assert.equal(normalizePhone('0056 9 1234 5678', '54'), '56912345678');
});

test('rejects empty or implausible numbers', () => {
  assert.equal(normalizePhone('', '56'), null);
  assert.equal(normalizePhone('123', '56'), null);
  assert.equal(normalizePhone('+1234567890123456', '56'), null);
  assert.equal(normalizePhone('abc', '56'), null);
});

test('masks all but the last digits', () => {
  assert.equal(maskPhone('56912345678'), '+56 ••• ••• 678');
});
