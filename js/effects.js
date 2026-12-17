const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Fills a container with CSS-animated snowflakes (randomized via custom properties). */
export function createSnow(container, count = 60) {
  if (!container || reducedMotion()) return;
  const flakes = ['❄', '❅', '❆', '•'];
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const flake = document.createElement('span');
    flake.className = 'flake';
    flake.textContent = flakes[i % flakes.length];
    flake.style.setProperty('--x', `${Math.random() * 100}vw`);
    flake.style.setProperty('--size', `${0.5 + Math.random() * 1.1}rem`);
    flake.style.setProperty('--fall', `${9 + Math.random() * 14}s`);
    flake.style.setProperty('--delay', `${-Math.random() * 20}s`);
    flake.style.setProperty('--sway', `${20 + Math.random() * 60}px`);
    flake.style.setProperty('--alpha', `${0.35 + Math.random() * 0.6}`);
    fragment.appendChild(flake);
  }
  container.appendChild(fragment);
}

/** A string of twinkling Christmas lights. */
export function createGarland(container, count = 22) {
  if (!container) return;
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const bulb = document.createElement('span');
    bulb.className = 'bulb';
    bulb.style.setProperty('--i', i);
    fragment.appendChild(bulb);
  }
  container.appendChild(fragment);
}

/** Celebratory confetti burst from the center of the screen. */
export function burstConfetti(count = 120) {
  if (reducedMotion()) return;
  const colors = ['#d7263d', '#f5c451', '#1f9d55', '#f4f7fb', '#4ea8de', '#ef476f'];
  const layer = document.createElement('div');
  layer.className = 'confetti-layer';
  layer.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('span');
    piece.className = 'confetti';
    const angle = Math.random() * Math.PI * 2;
    const distance = 120 + Math.random() * 380;
    piece.style.setProperty('--tx', `${Math.cos(angle) * distance}px`);
    piece.style.setProperty('--ty', `${Math.sin(angle) * distance - 160}px`);
    piece.style.setProperty('--rot', `${Math.random() * 1080 - 540}deg`);
    piece.style.setProperty('--color', colors[i % colors.length]);
    piece.style.setProperty('--dur', `${1.4 + Math.random() * 1.4}s`);
    piece.style.setProperty('--w', `${6 + Math.random() * 8}px`);
    layer.appendChild(piece);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 3200);
}
