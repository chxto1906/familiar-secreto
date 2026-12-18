import { decodePayload } from './codec.js';
import { formatDate } from './messages.js';
import { createSnow, createGarland, burstConfetti } from './effects.js';
import { generatePresentation, localPresentation } from './presentation.js';

const $ = (id) => document.getElementById(id);
const CLEAR_THRESHOLD = 0.5;

createSnow($('snow'), 45);
createGarland($('garland'));

const token = decodeURIComponent(location.hash.slice(1));
const data = decodePayload(token);
let showSpeech = () => {};

if (!data?.g || !data?.r) {
  $('invalid').hidden = false;
} else {
  start(data);
}

function start({ g, r, e, b, d, h }) {
  document.title = `🎁 ${g}, tu amigo secreto`;
  $('event-name').textContent = e || 'Familiar Secreto';
  $('greeting').textContent = `¡Hola, ${g}!`;
  $('receiver').textContent = r;
  $('budget').textContent = b ? `💰 Presupuesto: ${b}` : '';
  $('date').textContent = d ? `📅 Intercambio: ${formatDate(d)}` : '';
  $('intro').hidden = false;
  showSpeech = setupSpeech(token, r, h);

  $('gift').addEventListener('click', openGift, { once: true });
}

function openGift() {
  $('gift').classList.add('is-open');
  setTimeout(() => {
    $('intro').hidden = true;
    $('scratch-scene').hidden = false;
    setupScratch();
  }, 1100);
}

function setupScratch() {
  const card = $('scratch-card');
  const canvas = $('scratch');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const ratio = window.devicePixelRatio || 1;
  const { width, height } = card.getBoundingClientRect();
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  ctx.scale(ratio, ratio);

  // Gold foil with a candy pattern and instructions.
  const foil = ctx.createLinearGradient(0, 0, width, height);
  foil.addColorStop(0, '#f5c451');
  foil.addColorStop(0.5, '#fff1c1');
  foil.addColorStop(1, '#d99a2b');
  ctx.fillStyle = foil;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(164, 22, 26, 0.12)';
  for (let x = -height; x < width; x += 22) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 10, 0);
    ctx.lineTo(x + 10 + height, height);
    ctx.lineTo(x + height, height);
    ctx.fill();
  }
  ctx.fillStyle = '#7a1014';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 22px Nunito, system-ui, sans-serif';
  ctx.fillText('✨ Raspa aquí ✨', width / 2, height / 2);

  ctx.globalCompositeOperation = 'destination-out';
  let drawing = false;
  let last = null;
  let finished = false;
  let moves = 0;

  const point = (event) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const scratch = (from, to) => {
    ctx.lineWidth = 46;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  };

  const clearedRatio = () => {
    const { data: pixels } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let clear = 0;
    let total = 0;
    for (let i = 3; i < pixels.length; i += 4 * 16) {
      total++;
      if (pixels[i] === 0) clear++;
    }
    return clear / total;
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    canvas.classList.add('cleared');
    card.classList.add('revealed');
    $('reveal-all').hidden = true;
    $('details').hidden = false;
    showSpeech();
    burstConfetti(160);
    navigator.vibrate?.([60, 40, 120]);
  };

  canvas.addEventListener('pointerdown', (event) => {
    drawing = true;
    last = point(event);
    canvas.setPointerCapture(event.pointerId);
    scratch(last, last);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!drawing || finished) return;
    const next = point(event);
    scratch(last, next);
    last = next;
    if (++moves % 8 === 0 && clearedRatio() >= CLEAR_THRESHOLD) finish();
  });

  const stop = () => {
    drawing = false;
    if (!finished && clearedRatio() >= CLEAR_THRESHOLD) finish();
  };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);

  $('reveal-all').addEventListener('click', finish);
}

function setupSpeech(token, receiver, hints) {
  const button = $('speech-generate');
  const copy = $('speech-copy');
  const box = $('speech-text');
  const source = $('speech-source');
  const field = $('speech-hints');
  // Edits are kept per link, so reopening it shows the giver's own clues.
  const storageKey = `familiar-secreto:hints:${token}`;

  $('speech-name').textContent = receiver;
  field.value = readHints(storageKey) ?? hints ?? '';
  field.addEventListener('input', () => {
    try {
      localStorage.setItem(storageKey, field.value);
    } catch {
      // Private mode or full storage: edits just won't persist.
    }
  });

  let busy = false;
  const generate = async () => {
    if (busy) return;
    busy = true;
    button.disabled = true;
    box.classList.add('is-loading');
    box.textContent = '🎅 Pensando algo gracioso…';
    source.textContent = '';

    const previous = box.dataset.text;
    let result = await generatePresentation(field.value);
    // Templates can repeat; try a few times to show something new.
    for (let i = 0; result.source === 'local' && result.text === previous && i < 5; i++) {
      result = { text: localPresentation(field.value), source: 'local' };
    }

    box.classList.remove('is-loading');
    box.textContent = result.text;
    box.dataset.text = result.text;
    // Restart the pop animation for every new option.
    box.style.animation = 'none';
    void box.offsetWidth;
    box.style.animation = '';
    source.textContent = result.source === 'ai' ? '✨ Creada con IA' : '🎲 Creada con plantillas';
    button.disabled = false;
    busy = false;
  };

  button.addEventListener('click', generate);

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(box.textContent);
      copy.textContent = '✓ Copiado';
    } catch {
      copy.textContent = '⚠️ No se pudo copiar';
    }
    setTimeout(() => (copy.textContent = '📋 Copiar'), 1800);
  });

  return generate;
}

function readHints(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
