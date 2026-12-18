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

test('localPresentation weaves every clue into a funny speech', () => {
  const text = localPresentation('Le encanta el café, siempre llega tarde', fixedRandom);
  assert.match(text, /le encanta el café/i);
  assert.match(text, /siempre llega tarde/i);
  assert.ok(text.length > 60);
});

test('localPresentation works without a description', () => {
  const text = localPresentation('', fixedRandom);
  assert.ok(text.length > 40);
});

test('generatePresentation returns the AI text and never sends the receiver name', async () => {
  let request;
  const fetchFn = async (url, init) => {
    request = { url, body: JSON.parse(init.body) };
    return { ok: true, json: async () => ({ choices: [{ message: { content: '  "Mi amigo secreto toma más café que agua."  ' } }] }) };
  };
  const result = await generatePresentation('Le encanta el café', { fetchFn });
  assert.equal(request.url, AI_ENDPOINT);
  assert.match(JSON.stringify(request.body.messages), /Le encanta el café/);
  assert.deepEqual(result, { text: 'Mi amigo secreto toma más café que agua.', source: 'ai' });
});

test('generatePresentation falls back to local templates when the AI fails', async () => {
  const failures = [
    async () => ({ ok: false, status: 402, json: async () => ({}) }),
    async () => { throw new Error('offline'); },
    async () => ({ ok: true, json: async () => ({ choices: [] }) }),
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
