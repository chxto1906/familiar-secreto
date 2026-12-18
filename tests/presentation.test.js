import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitClues, localPresentation, generatePresentation, AI_ENDPOINT } from '../js/presentation.js';

const fixedRandom = () => 0;

test('splitClues breaks a description into trimmed clues', () => {
  assert.deepEqual(splitClues('Le encanta el café, siempre llega tarde;\n canta en la ducha.'), [
    'Le encanta el café',
    'siempre llega tarde',
    'canta en la ducha',
  ]);
  assert.deepEqual(splitClues('   '), []);
  assert.deepEqual(splitClues(undefined), []);
});

test('localPresentation starts with "Mi familiar secreto" and weaves the clues', () => {
  for (let i = 0; i < 20; i++) {
    const text = localPresentation('Ama el café, siempre llega tarde', () => (i % 10) / 10);
    assert.match(text, /^Mi familiar secreto /);
    assert.match(text, /ama el café/);
    assert.match(text, /siempre llega tarde/);
    assert.ok(text.length <= 200, `too long: ${text}`);
  }
});

test('localPresentation stays brief with many clues', () => {
  const clues = ['ama el café', 'llega tarde', 'canta en la ducha', 'ronca', 'baila salsa'];
  const text = localPresentation(clues.join(', '), fixedRandom);
  assert.ok(text.length <= 200, `too long: ${text}`);
  assert.equal(clues.filter((c) => text.includes(c)).length, 3, 'uses three clues');
});

test('localPresentation offers several different options for the same clues', () => {
  const options = new Set(Array.from({ length: 40 }, () => localPresentation('ama el café, llega tarde, ronca')));
  assert.ok(options.size >= 8, `only ${options.size} options`);
});

test('localPresentation keeps grammar for clues starting with "le"', () => {
  assert.match(localPresentation('le encanta el café', fixedRandom), /^Mi familiar secreto es alguien a quien le encanta el café/);
});

test('localPresentation works without a description', () => {
  const text = localPresentation('', fixedRandom);
  assert.match(text, /^Mi familiar secreto /);
});

test('generatePresentation returns the AI text and never sends the receiver name', async () => {
  let request;
  const fetchFn = async (url, init) => {
    request = { url, body: JSON.parse(init.body) };
    return { ok: true, json: async () => ({ choices: [{ message: { content: '  "Mi familiar secreto toma más café que agua."  ' } }] }) };
  };
  const result = await generatePresentation('Le encanta el café', { fetchFn });
  assert.equal(request.url, AI_ENDPOINT);
  assert.match(JSON.stringify(request.body.messages), /Le encanta el café/);
  assert.deepEqual(result, { text: 'Mi familiar secreto toma más café que agua.', source: 'ai' });
  assert.match(JSON.stringify(request.body.messages), /Mi familiar secreto/);
});

test('generatePresentation falls back to local templates when the AI fails', async () => {
  const failures = [
    async () => ({ ok: false, status: 402, json: async () => ({}) }),
    async () => { throw new Error('offline'); },
    async () => ({ ok: true, json: async () => ({ choices: [] }) }),
    async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'Mi amigo secreto toma café.' } }] }) }),
    async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'Mi familiar secreto ' + 'bla '.repeat(90) } }] }) }),
  ];
  for (const fetchFn of failures) {
    const result = await generatePresentation('Le encanta el café', { fetchFn, random: fixedRandom });
    assert.equal(result.source, 'local');
    assert.match(result.text, /le encanta el café/i);
  }
});

test('generatePresentation skips the AI when there is no description', async () => {
  let called = false;
  const result = await generatePresentation('  ', { fetchFn: async () => { called = true; }, random: fixedRandom });
  assert.equal(called, false);
  assert.equal(result.source, 'local');
});
