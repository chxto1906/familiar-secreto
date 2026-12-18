// Funny "who is my secret friend" speech for the gift exchange day.
// Tries a free AI text API (Pollinations, no key, rate limited) and always
// falls back to local templates, so the button works offline too.
// Only the description is sent to the AI, never the receiver's name.

export const AI_ENDPOINT = 'https://text.pollinations.ai/openai';
const AI_TIMEOUT_MS = 20000;
const MAX_CLUES = 5;
const MAX_AI_LENGTH = 900;

export function splitClues(description) {
  return String(description ?? '')
    .split(/[\n,;.]+/)
    .map((clue) => clue.trim())
    .filter(Boolean)
    .slice(0, MAX_CLUES);
}

const pick = (list, random) => list[Math.floor(random() * list.length) % list.length];
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);

const OPENINGS = [
  '🎤 Damas y caballeros, atención, que esto se pone serio.',
  '🥁 Redoble de tambores, por favor...',
  '🎄 Familia querida, prepárense para adivinar.',
  '🎅 Esta persona es tan especial que Santa me pidió su autógrafo.',
  '🦌 Hasta los renos se enteraron de quién es mi amigo secreto.',
];

const CLUE_LINES = [
  (clue) => `Otra pista: ${lower(clue)}.`,
  (clue) => `Dato curioso: ${lower(clue)}.`,
  (clue) => `Fuentes muy confiables me cuentan que ${lower(clue)}.`,
  (clue) => `Y que no lo niegue: ${lower(clue)}.`,
];

const GENERIC_CLUES = [
  'Es parte de esta familia, eso ya ayuda muchísimo.',
  'Tiene una sonrisa que ilumina más que el árbol de Navidad.',
  'Seguro come más pan de pascua del que admite.',
];

const CLOSINGS = [
  '¿Ya adivinaron quién es? 🎁',
  'Si nadie adivina, el regalo me lo quedo yo. 😏',
  '¡Un aplauso para mi amigo secreto! 👏',
  'Con ustedes... ¡la estrella de esta Navidad! ⭐',
];

export function localPresentation(description, random = Math.random) {
  const clues = splitClues(description);
  const offset = Math.floor(random() * CLUE_LINES.length);
  const body = clues.length
    ? clues.map((clue, i) => (i === 0 ? `Primera pista: ${lower(clue)}.` : CLUE_LINES[(offset + i) % CLUE_LINES.length](clue)))
    : [pick(GENERIC_CLUES, random)];
  return [pick(OPENINGS, random), ...body, pick(CLOSINGS, random)].join(' ');
}

function buildMessages(description) {
  return [
    {
      role: 'system',
      content:
        'Eres un animador navideño muy gracioso y cariñoso. Escribes en español neutro, para toda la familia, sin groserías ni burlas hirientes. Respondes solo con el texto pedido, sin comillas ni títulos.',
    },
    {
      role: 'user',
      content: `Escribe una presentación graciosa de 3 o 4 frases para leer en voz alta el día del intercambio de amigo secreto. Debe dar pistas de quién es mi amigo secreto SIN decir su nombre, para que la familia adivine. Pistas sobre la persona: ${description}`,
    },
  ];
}

function cleanAiText(content) {
  if (typeof content !== 'string') return '';
  return content.trim().replace(/^["“«']+|["”»']+$/g, '').trim();
}

export async function generatePresentation(description, { fetchFn = globalThis.fetch, random = Math.random, timeoutMs = AI_TIMEOUT_MS } = {}) {
  const fallback = { text: localPresentation(description, random), source: 'local' };
  if (!splitClues(description).length || typeof fetchFn !== 'function') return fallback;

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetchFn(AI_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai', private: true, messages: buildMessages(description) }),
      signal: controller?.signal,
    });
    if (!response?.ok) return fallback;
    const data = await response.json();
    const text = cleanAiText(data?.choices?.[0]?.message?.content);
    return text && text.length <= MAX_AI_LENGTH ? { text, source: 'ai' } : fallback;
  } catch {
    return fallback;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
