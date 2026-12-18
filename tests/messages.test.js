import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDeliveries, resolveDeliveryPhone } from '../js/messages.js';
import { decodePayload } from '../js/codec.js';

const state = {
  event: { name: 'Navidad 2026', budget: '$20.000', date: '2026-12-24', note: 'Nos vemos en casa de la abuela', countryCode: '56' },
  families: [
    { id: 'f1', name: 'Pérez' },
    { id: 'f2', name: 'Soto' },
  ],
  participants: [
    { id: 'ana', name: 'Ana', familyId: 'f1', kind: 'adult', phone: '912345678' },
    { id: 'tomi', name: 'Tomi', familyId: 'f1', kind: 'kid', guardianId: 'ana' },
    { id: 'luis', name: 'Luis', familyId: 'f2', kind: 'adult', phone: '+56 9 8765 4321', description: 'Ama el asado y cuenta chistes malos' },
    { id: 'sofi', name: 'Sofi', familyId: 'f2', kind: 'kid', guardianId: '', phone: '911112222' },
  ],
};
const assignments = [
  { giverId: 'ana', receiverId: 'luis' },
  { giverId: 'tomi', receiverId: 'sofi' },
  { giverId: 'luis', receiverId: 'tomi' },
  { giverId: 'sofi', receiverId: 'ana' },
];
const base = 'https://example.com/app/';

test('a kid with a guardian receives on the guardian phone', () => {
  assert.equal(resolveDeliveryPhone(state, state.participants[1]), '56912345678');
});

test('a kid without a guardian uses the number the admin typed', () => {
  assert.equal(resolveDeliveryPhone(state, state.participants[3]), '56911112222');
});

test('groups results by phone: one WhatsApp per number', () => {
  const deliveries = buildDeliveries(state, assignments, base);
  assert.equal(deliveries.length, 3);
  const ana = deliveries.find((d) => d.phone === '56912345678');
  assert.deepEqual(ana.giverIds, ['ana', 'tomi']);
  assert.match(ana.waUrl, /^https:\/\/wa\.me\/56912345678\?text=/);
});

test('the message carries reveal links but never the receiver names', () => {
  const deliveries = buildDeliveries(state, assignments, base);
  const ana = deliveries.find((d) => d.phone === '56912345678');
  assert.ok(!ana.text.includes('Luis'), 'receiver name must stay hidden');
  assert.ok(!ana.text.includes('Sofi'), 'receiver name must stay hidden');
  assert.ok(ana.text.includes('Navidad 2026'));
  assert.ok(ana.text.includes('Tomi'), 'mentions the kid the guardian is responsible for');

  const links = ana.text.match(/https:\/\/example\.com\/app\/reveal\.html#\S+/g);
  assert.equal(links.length, 2);
  const decoded = links.map((l) => decodePayload(l.split('#')[1]));
  assert.deepEqual(decoded.map((d) => [d.g, d.r]), [['Ana', 'Luis'], ['Tomi', 'Sofi']]);
  assert.equal(decoded[0].b, undefined, 'budget, date and event name already travel in the message text');
  assert.equal(decoded[0].e, undefined);
  assert.ok(links[0].length < 140, `link too long: ${links[0].length}`);
});

test('the reveal link carries the receiver description as presentation hints', () => {
  const deliveries = buildDeliveries(state, assignments, base);
  const ana = deliveries.find((d) => d.phone === '56912345678');
  const [anaLink, tomiLink] = ana.links.map((l) => decodePayload(l.link.split('#')[1]));
  assert.equal(anaLink.h, 'Ama el asado y cuenta chistes malos');
  assert.equal(tomiLink.h, undefined, 'no hints when the receiver has no description');
  assert.ok(!ana.text.includes('asado'), 'hints stay inside the link, not in the WhatsApp text');
});
