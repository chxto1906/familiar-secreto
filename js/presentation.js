// Funny "who is my secret friend" speech for the gift exchange day.
// Uses Google Gemini (free tier) when an API key is configured, and always
// falls back to local templates, so it works offline or without a key too.
// Only the description is sent to the AI, never the receiver's name.

import { GEMINI_API_KEY } from './config.js';

// Tried in order: "lite" answers in about a second; "flash" is often overloaded (503).
export const AI_MODELS = ['gemini-flash-lite-latest', 'gemini-flash-latest'];
export const aiEndpoint = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
const AI_TIMEOUT_MS = 8000;
const MAX_CLUES = 5;
const MAX_AI_LENGTH = 280;

export function splitClues(description) {
  return String(description ?? '')
    .split(/[\n,;.]+/)
    .map((clue) => clue.trim())
    .filter(Boolean)
    .slice(0, MAX_CLUES);
}

const PREFIX = 'Mi familiar secreto';
const MAX_LOCAL_CLUES = 3;

const pick = (list, random) => list[Math.floor(random() * list.length) % list.length];
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);

function joinClues(clues) {
  if (clues.length < 2) return clues.join('');
  return `${clues.slice(0, -1).join(', ')} y ${clues[clues.length - 1]}`;
}

const PUNCHLINES = [
  'Si nadie adivina, el regalo me lo quedo yo. 😏',
  '¿Adivinan o les doy más pistas? 🤭',
  'Santa ya sabe quién es... ¿y ustedes? 🎅',
  'Ni los renos aguantan tanto talento. 🦌',
  '¡Que alguien le dé un premio! 🏆',
  'Y aun así, Santa le sigue trayendo regalos. 😇',
  'Un aplauso, que se lo ganó a pulso. 👏',
  'Pista final: está aquí y ya se le subieron los colores. 🫣',
  '¿Ya saben quién es o sigo contando secretos? 🤐',
  'Lo dije con cariño, ¡no me quiten el regalo! 🎁',
];

const GENERIC = [
  'es de esta familia... y eso ya es mucha pista. 😏',
  'come más pan de pascua del que admite. 🎄',
  'tiene una sonrisa que alumbra más que el árbol. ✨',
];

function shuffle(list, random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function localPresentation(description, random = Math.random) {
  const clues = shuffle(splitClues(description), random).slice(0, MAX_LOCAL_CLUES).map(lower);
  if (!clues.length) return `${PREFIX} ${pick(GENERIC, random)}`;
  // "le encanta..." needs "a quien" to stay grammatical after the prefix.
  const lead = /^les?\s/.test(clues[0]) ? 'es alguien a quien ' : '';
  return `${PREFIX} ${lead}${joinClues(clues)}. ${pick(PUNCHLINES, random)}`;
}

const SYSTEM_PROMPT =
  'Eres un comediante navideño muy ingenioso. Escribes en español latinoamericano neutro (usa "ustedes", nunca "vosotros"), para toda la familia, sin groserías ni burlas hirientes. Respondes solo con el texto pedido, sin comillas ni títulos.';

function buildRequest(description) {
  const prompt = `Escribe una presentación MUY breve y MUY chistosa (máximo 2 frases cortas, menos de 35 palabras) para leer en voz alta en el intercambio de regalos. Debe empezar exactamente con "${PREFIX}" y dar pistas de la persona SIN decir su nombre, para que la familia adivine. Pistas: ${description}`;
  return {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: 1.1 },
  };
}

function cleanAiText(content) {
  if (typeof content !== 'string') return '';
  return content.trim().replace(/^["“«']+|["”»']+$/g, '').trim();
}

export async function generatePresentation(
  description,
  { fetchFn = globalThis.fetch, apiKey = GEMINI_API_KEY, random = Math.random, timeoutMs = AI_TIMEOUT_MS } = {},
) {
  const fallback = { text: localPresentation(description, random), source: 'local' };
  if (!apiKey || !splitClues(description).length || typeof fetchFn !== 'function') return fallback;

  for (const model of AI_MODELS) {
    const text = await askModel(model, description, { fetchFn, apiKey, timeoutMs });
    if (text) return { text, source: 'ai' };
  }
  return fallback;
}

async function askModel(model, description, { fetchFn, apiKey, timeoutMs }) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetchFn(aiEndpoint(model), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(buildRequest(description)),
      signal: controller?.signal,
    });
    if (!response?.ok) return null;
    const data = await response.json();
    const parts = data?.candidates?.[0]?.content?.parts ?? [];
    const text = cleanAiText(parts.map((part) => (part.thought ? '' : part.text ?? '')).join(''));
    return text.startsWith(PREFIX) && text.length <= MAX_AI_LENGTH ? text : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
