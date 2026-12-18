import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitClues, localPresentation, generatePresentation, AI_MODELS, aiEndpoint } from '../js/presentation.js';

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

const KEY = 'test-key';
const gemini = (text) => async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) });

test('generatePresentation returns the Gemini text and never sends the receiver name', async () => {
  let request;
  const fetchFn = async (url, init) => {
    request = { url, headers: init.headers, body: JSON.parse(init.body) };
    return gemini('  "Mi familiar secreto toma más café que agua."  ')();
  };
  const result = await generatePresentation('Le encanta el café', { fetchFn, apiKey: KEY });
  assert.equal(request.url, aiEndpoint(AI_MODELS[0]));
  assert.equal(request.headers['x-goog-api-key'], KEY);
  assert.ok(!request.url.includes(KEY), 'the key never goes in the URL');
  const prompt = JSON.stringify(request.body);
  assert.match(prompt, /Le encanta el café/);
  assert.match(prompt, /Mi familiar secreto/);
  assert.deepEqual(result, { text: 'Mi familiar secreto toma más café que agua.', source: 'ai' });
});

test('generatePresentation tries the next model when one is overloaded', async () => {
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    return urls.length === 1 ? { ok: false, status: 503, json: async () => ({}) } : gemini('Mi familiar secreto vive en la parrilla.')();
  };
  const result = await generatePresentation('ama el asado', { fetchFn, apiKey: KEY });
  assert.deepEqual(urls, AI_MODELS.slice(0, 2).map(aiEndpoint));
  assert.deepEqual(result, { text: 'Mi familiar secreto vive en la parrilla.', source: 'ai' });
});

test('generatePresentation falls back to local templates when the AI fails', async () => {
  const failures = [
    async () => ({ ok: false, status: 429, json: async () => ({}) }),
    async () => { throw new Error('offline'); },
    async () => ({ ok: true, json: async () => ({ candidates: [] }) }),
    gemini('Mi amigo secreto toma café.'),
    gemini('Mi familiar secreto ' + 'bla '.repeat(90)),
  ];
  for (const fetchFn of failures) {
    const result = await generatePresentation('Le encanta el café', { fetchFn, apiKey: KEY, random: fixedRandom });
    assert.equal(result.source, 'local');
    assert.match(result.text, /le encanta el café/i);
  }
});

test('generatePresentation skips the AI when there is no description or no API key', async () => {
  let called = false;
  const fetchFn = async () => { called = true; };
  assert.equal((await generatePresentation('  ', { fetchFn, apiKey: KEY, random: fixedRandom })).source, 'local');
  assert.equal((await generatePresentation('ama el café', { fetchFn, apiKey: '', random: fixedRandom })).source, 'local');
  assert.equal(called, false);
});
