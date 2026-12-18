import { loadDb, saveDb, uid, FAMILY_STYLES, createSorteo, duplicateSorteo, STORAGE_KEY, LEGACY_KEY } from './store.js';
import { hasAdmin, adminName, createAdmin, verifyAdmin, resetAdmin, AuthError, AUTH_KEY } from './auth.js';
import { drawAssignments, checkFeasibility } from './draw.js';
import { buildDeliveries, resolveDeliveryPhone, formatDate } from './messages.js';
import { normalizePhone, maskPhone } from './phone.js';
import { createSnow, createGarland, burstConfetti } from './effects.js';

const COUNTRY_CODES = [
  ['56', '🇨🇱 Chile (+56)'],
  ['54', '🇦🇷 Argentina (+54)'],
  ['591', '🇧🇴 Bolivia (+591)'],
  ['57', '🇨🇴 Colombia (+57)'],
  ['593', '🇪🇨 Ecuador (+593)'],
  ['34', '🇪🇸 España (+34)'],
  ['1', '🇺🇸 Estados Unidos (+1)'],
  ['52', '🇲🇽 México (+52)'],
  ['595', '🇵🇾 Paraguay (+595)'],
  ['51', '🇵🇪 Perú (+51)'],
  ['598', '🇺🇾 Uruguay (+598)'],
  ['58', '🇻🇪 Venezuela (+58)'],
];

const STEPS = [
  { id: 'event', icon: '📜', label: 'Evento' },
  { id: 'families', icon: '🏡', label: 'Familias' },
  { id: 'draw', icon: '🎲', label: 'Sorteo' },
  { id: 'send', icon: '💌', label: 'Envío' },
];

const WA_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" class="wa-icon"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>';

const db = loadDb();
/** The open sorteo, or null while the "Mis sorteos" list is shown. */
let state = db.sorteos.find((s) => s.id === db.currentId) ?? null;

/** The session lasts until the tab or installed app is closed. */
const SESSION_KEY = 'familiar-secreto:session';
/** Written on logout so every other open tab locks too (sessionStorage is per tab). */
const LOCK_SIGNAL_KEY = 'familiar-secreto:lock-signal';
let unlocked = hasAdmin() && sessionStorage.getItem(SESSION_KEY) === '1';
const $ = (selector, root = document) => root.querySelector(selector);
const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function commit(mutate, { rerender = true } = {}) {
  mutate(state);
  saveDb(db);
  if (rerender) render();
}

function openSorteo(id) {
  db.currentId = id;
  state = db.sorteos.find((s) => s.id === id) ?? null;
  saveDb(db);
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

const familyById = (id) => state.families.find((f) => f.id === id);
const membersOf = (familyId) => state.participants.filter((p) => p.familyId === familyId);
const styleOf = (family) => FAMILY_STYLES[family?.styleIndex ?? 0] ?? FAMILY_STYLES[0];
const initial = (name) => esc((name || '?').trim().charAt(0).toUpperCase());
const appBaseUrl = () => new URL('./', location.href).href;
const isLocalHost = () => ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol === 'file:';

/* ---------- Validation ---------- */

function computeIssues() {
  const issues = [];
  if (!state.event.name.trim()) issues.push({ text: 'Ponle un nombre al evento.', step: 'event' });

  for (const family of state.families) {
    if (membersOf(family.id).length === 0) {
      issues.push({ text: `La familia ${family.name} no tiene integrantes.`, step: 'families', warning: true });
    }
  }
  for (const p of state.participants) {
    if (!resolveDeliveryPhone(state, p)) {
      issues.push({
        text: p.kind === 'kid' ? `${p.name}: elige un responsable o escribe un WhatsApp.` : `${p.name}: falta un WhatsApp válido.`,
        step: 'families',
      });
    }
  }

  const feasibility = checkFeasibility(state.participants);
  if (!feasibility.ok) {
    const texts = {
      TOO_FEW: 'Necesitas al menos 2 participantes.',
      ONE_FAMILY: 'Necesitas al menos 2 familias con integrantes.',
      INFEASIBLE: `La familia ${familyById(feasibility.familyId)?.name ?? ''} tiene más integrantes que todas las demás juntas. Agrega ${feasibility.missing} participante(s) en otras familias para que nadie le regale a su propia familia.`,
    };
    issues.push({ text: texts[feasibility.code], step: 'families' });
  }
  return issues;
}

const blockingIssues = () => computeIssues().filter((i) => !i.warning);

function stepDone(id) {
  if (id === 'event') return Boolean(state.event.name.trim());
  if (id === 'families') return blockingIssues().every((i) => i.step !== 'families');
  if (id === 'draw') return Boolean(state.draw);
  if (id === 'send') {
    if (!state.draw) return false;
    const total = buildDeliveries(state, state.draw.assignments, appBaseUrl()).length;
    return total > 0 && Object.keys(state.draw.sent ?? {}).length >= total;
  }
  return false;
}

/* ---------- Rendering ---------- */

function render() {
  const view = $('#view');
  $('#stepper').hidden = !unlocked || !state;
  $('#home-link').hidden = !unlocked || !state;
  $('#logout').hidden = !unlocked;
  if (!unlocked) {
    view.innerHTML = renderAuth();
    view.dataset.step = 'auth';
    view.querySelector('input')?.focus();
    return;
  }
  if (!state) {
    view.innerHTML = renderHome();
    view.dataset.step = 'home';
    return;
  }
  renderStepper();
  view.innerHTML = VIEWS[state.step]();
  view.dataset.step = state.step;
}

function renderAuth() {
  const setup = !hasAdmin();
  const name = adminName();
  return `
    <section class="card auth-card reveal-in">
      <div class="auth-lock" aria-hidden="true">${setup ? '🎅' : '🔒'}</div>
      <h2 class="card-title center">${setup ? 'Crea tu cuenta de administrador' : `¡Hola${name ? `, ${esc(name)}` : ''}!`}</h2>
      <p class="muted center">${setup ? 'Solo tú podrás crear y ver los sorteos en este dispositivo.' : 'Ingresa para administrar tus sorteos.'}</p>
      <form id="auth-form" class="auth-form" data-mode="${setup ? 'setup' : 'login'}" novalidate>
        <label class="field">
          <span>Usuario</span>
          <input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="40" required />
        </label>
        <label class="field">
          <span>Contraseña</span>
          <input name="password" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" required />
        </label>
        ${setup ? `
        <label class="field">
          <span>Repite la contraseña</span>
          <input name="confirm" type="password" autocomplete="new-password" required />
        </label>` : ''}
        <p class="error-text auth-error" id="auth-error" role="alert"></p>
        <button class="btn primary candy xl" type="submit">${setup ? 'Crear cuenta y entrar' : 'Ingresar'}</button>
      </form>
      ${setup
        ? '<p class="hint center">Usuario de al menos 3 caracteres y contraseña de al menos 6. Guárdala bien: si la olvidas, tendrás que borrar los datos para crear otra.</p>'
        : '<div class="danger-zone"><button class="btn link" data-action="forgot-password">Olvidé mi contraseña</button></div>'}
    </section>`;
}

const AUTH_MESSAGES = {
  USERNAME_SHORT: 'El usuario debe tener al menos 3 caracteres.',
  PASSWORD_SHORT: 'La contraseña debe tener al menos 6 caracteres.',
  MISMATCH: 'Las contraseñas no coinciden.',
  WRONG: 'Usuario o contraseña incorrectos.',
  ADMIN_EXISTS: 'Ya existe un administrador en este dispositivo.',
};

async function submitAuth(form) {
  const error = $('#auth-error');
  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  error.textContent = '';
  try {
    if (form.dataset.mode === 'setup') {
      if (form.password.value !== form.confirm.value) throw new AuthError('MISMATCH');
      await createAdmin(form.username.value, form.password.value);
      toast('Cuenta creada 🎅');
    } else if (!(await verifyAdmin(form.username.value, form.password.value))) {
      await new Promise((r) => setTimeout(r, 700)); // slow down guessing
      throw new AuthError('WRONG');
    }
    sessionStorage.setItem(SESSION_KEY, '1');
    unlocked = true;
    render();
  } catch (e) {
    error.textContent = AUTH_MESSAGES[e.code] ?? 'Algo salió mal, inténtalo de nuevo.';
    form.classList.remove('shake');
    void form.offsetWidth; // restart the animation
    form.classList.add('shake');
    form.password.select();
    button.disabled = false;
  }
}

function sorteoStatus(sorteo) {
  if (!sorteo.draw) return { label: 'Borrador', tone: 'draft' };
  const deliveries = buildDeliveries(sorteo, sorteo.draw.assignments, appBaseUrl());
  const sent = deliveries.filter((d) => sorteo.draw.sent?.[d.phone]).length;
  if (deliveries.length && sent >= deliveries.length) return { label: 'Completado ✓', tone: 'done' };
  return { label: `Sorteado · ${sent}/${deliveries.length} enviados`, tone: 'drawn' };
}

function renderHome() {
  const sorteos = [...db.sorteos].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const cards = sorteos.map((s, index) => {
    const status = sorteoStatus(s);
    const people = s.participants.length;
    const style = FAMILY_STYLES[index % FAMILY_STYLES.length];
    return `
      <article class="sorteo-card reveal-in" style="--accent:${style.color}; --delay:${index * 60}ms">
        <button class="sorteo-open" data-action="open-sorteo" data-id="${s.id}">
          <span class="family-emoji" aria-hidden="true">${style.emoji}</span>
          <span class="sorteo-info">
            <strong>${esc(s.event.name || 'Sin nombre')}</strong>
            <small>${s.families.length} familia${s.families.length === 1 ? '' : 's'} · ${people} participante${people === 1 ? '' : 's'}${s.event.date ? ` · ${esc(formatDate(s.event.date))}` : ''}</small>
          </span>
          <span class="status ${status.tone}">${status.label}</span>
        </button>
        <button class="icon-btn" data-action="duplicate-sorteo" data-id="${s.id}" aria-label="Duplicar ${esc(s.event.name)}" title="Duplicar">📑</button>
        <button class="icon-btn" data-action="delete-sorteo" data-id="${s.id}" aria-label="Eliminar ${esc(s.event.name)}" title="Eliminar">🗑️</button>
      </article>`;
  }).join('');
  return `
    <div class="section-head">
      <div>
        <h2 class="card-title">🎁 Mis sorteos</h2>
        <p class="muted">Crea un sorteo por grupo familiar o por año. Cada uno tiene sus propias familias y resultados.</p>
      </div>
      ${sorteos.length ? '<button class="btn primary" data-action="new-sorteo">+ Sorteo</button>' : ''}
    </div>
    ${sorteos.length
      ? `<div class="sorteos">${cards}</div>`
      : `<div class="empty reveal-in">
           <div class="empty-art" aria-hidden="true">🎄</div>
           <p>Aún no tienes sorteos. ¡Crea el primero!</p>
           <button class="btn primary candy" data-action="new-sorteo">+ Crear sorteo</button>
         </div>`}`;
}

function renderStepper() {
  $('#stepper').innerHTML = STEPS.map((step, index) => {
    const active = state.step === step.id;
    const disabled = step.id === 'send' && !state.draw;
    return `
      <button class="step ${active ? 'is-active' : ''} ${stepDone(step.id) ? 'is-done' : ''}"
        data-action="go" data-step="${step.id}" ${disabled ? 'disabled' : ''} ${active ? 'aria-current="step"' : ''}>
        <span class="step-icon" aria-hidden="true">${step.icon}</span>
        <span class="step-label"><small>Paso ${index + 1}</small>${step.label}</span>
      </button>`;
  }).join('<span class="step-line" aria-hidden="true"></span>');
}

function nav(next, label, { disabled = false } = {}) {
  return `<div class="view-nav"><button class="btn primary candy" data-action="go" data-step="${next}" ${disabled ? 'disabled' : ''}>${label}</button></div>`;
}

const VIEWS = {
  event() {
    const e = state.event;
    return `
      <section class="card reveal-in">
        <h2 class="card-title">📜 Datos del evento</h2>
        <p class="muted">Esto aparecerá en el mensaje que recibe cada participante.</p>
        <div class="grid-2">
          <label class="field span-2">
            <span>Nombre del evento</span>
            <input data-field="name" value="${esc(e.name)}" maxlength="60" placeholder="Navidad en Familia" />
          </label>
          <label class="field">
            <span>Presupuesto sugerido</span>
            <input data-field="budget" value="${esc(e.budget)}" maxlength="30" placeholder="$20.000" />
          </label>
          <label class="field">
            <span>Fecha del intercambio</span>
            <input data-field="date" type="date" value="${esc(e.date)}" />
          </label>
          <label class="field span-2">
            <span>Mensaje para todos <em>(opcional)</em></span>
            <textarea data-field="note" maxlength="200" rows="2" placeholder="¡Nos vemos en casa de la abuela!">${esc(e.note)}</textarea>
          </label>
          <label class="field span-2">
            <span>País de los WhatsApp</span>
            <select data-field="countryCode">
              ${COUNTRY_CODES.map(([code, label]) => `<option value="${code}" ${code === e.countryCode ? 'selected' : ''}>${label}</option>`).join('')}
            </select>
            <small class="hint">Se agrega a los números escritos sin código de país.</small>
          </label>
        </div>
      </section>
      ${nav('families', 'Siguiente: Familias →')}
      <div class="danger-zone"><button class="btn link" data-action="delete-sorteo" data-id="${state.id}">Eliminar este sorteo</button></div>`;
  },

  families() {
    const locked = Boolean(state.draw);
    const cards = state.families.map((family, index) => familyCard(family, index, locked)).join('');
    const total = state.participants.length;
    return `
      ${locked ? `<div class="banner">🔒 El sorteo ya se realizó. Para editar las familias, <button class="btn link" data-action="redo-draw">rehaz el sorteo</button>.</div>` : ''}
      <div class="section-head">
        <div>
          <h2 class="card-title">🏡 Familias</h2>
          <p class="muted">Nadie podrá regalarle a alguien de su propia familia. ${total ? `<strong>${total}</strong> participante${total === 1 ? '' : 's'}.` : ''}</p>
        </div>
        ${locked ? '' : '<button class="btn primary" data-action="add-family">+ Familia</button>'}
      </div>
      ${state.families.length
        ? `<div class="families">${cards}</div>`
        : `<div class="empty reveal-in">
             <div class="empty-art" aria-hidden="true">🎄</div>
             <p>Aún no hay familias. Agrega la primera para comenzar.</p>
             <button class="btn primary candy" data-action="add-family">+ Agregar familia</button>
           </div>`}
      ${nav('draw', 'Siguiente: Sorteo →', { disabled: state.families.length === 0 })}`;
  },

  draw() {
    if (state.draw) {
      return `
        <section class="card center reveal-in">
          <div class="done-art" aria-hidden="true">🎉</div>
          <h2 class="card-title">¡Sorteo realizado!</h2>
          <p class="muted">Nadie, ni siquiera tú, puede ver los resultados. Solo falta enviarlos.</p>
          <button class="btn primary candy" data-action="go" data-step="send">💌 Ir a enviar</button>
        </section>
        <div class="danger-zone"><button class="btn link" data-action="redo-draw">Rehacer el sorteo</button></div>`;
    }
    const issues = computeIssues();
    const blocking = issues.filter((i) => !i.warning);
    const kids = state.participants.filter((p) => p.kind === 'kid').length;
    const familiesWithMembers = state.families.filter((f) => membersOf(f.id).length).length;
    return `
      <section class="card reveal-in">
        <h2 class="card-title">🎲 Todo listo para sortear</h2>
        <div class="stats">
          <div class="stat"><strong>${familiesWithMembers}</strong><span>familias</span></div>
          <div class="stat"><strong>${state.participants.length}</strong><span>participantes</span></div>
          <div class="stat"><strong>${kids}</strong><span>niños</span></div>
        </div>
        <ul class="checklist">
          <li class="${blocking.length ? '' : 'ok'}">${blocking.length ? '⚠️' : '✅'} ${blocking.length ? 'Hay cosas por resolver:' : 'Reglas listas: nadie le regala a su familia.'}</li>
          ${issues.map((i) => `<li class="${i.warning ? 'warn' : 'bad'}"><button class="btn link" data-action="go" data-step="${i.step}">${esc(i.text)}</button></li>`).join('')}
        </ul>
        <button class="btn primary candy xl ${blocking.length ? '' : 'pulse'}" data-action="draw" ${blocking.length ? 'disabled' : ''}>
          ✨ ¡Sortear ahora!
        </button>
        <p class="hint center">El sorteo es aleatorio y usa el generador criptográfico de tu dispositivo.</p>
      </section>`;
  },

  send() {
    if (!state.draw) return VIEWS.draw();
    const deliveries = buildDeliveries(state, state.draw.assignments, appBaseUrl());
    const sent = state.draw.sent ?? {};
    const sentCount = deliveries.filter((d) => sent[d.phone]).length;
    const pct = deliveries.length ? Math.round((sentCount / deliveries.length) * 100) : 0;
    return `
      ${isLocalHost() ? '<div class="banner warn">⚠️ Estás usando la app en tu computador local. Publícala en internet (por ejemplo, en Netlify o GitHub Pages) para que los links funcionen en los celulares de tu familia.</div>' : ''}
      <section class="card reveal-in">
        <div class="section-head">
          <div>
            <h2 class="card-title">💌 Enviar resultados</h2>
            <p class="muted">Toca <strong>Enviar</strong>: se abrirá WhatsApp con el mensaje listo. Los niños reciben su link en el WhatsApp de su responsable.</p>
          </div>
        </div>
        <div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
          <div class="progress-bar" style="--pct:${pct}%"></div>
          <span class="progress-label">${sentCount} de ${deliveries.length} enviados</span>
        </div>
        <ul class="deliveries">
          ${deliveries.map((d) => deliveryItem(d, Boolean(sent[d.phone]))).join('')}
        </ul>
        ${sentCount === deliveries.length && deliveries.length ? '<p class="all-sent">🎄 ¡Listo! Todos recibieron su amigo secreto. ¡Feliz Navidad!</p>' : ''}
      </section>
      <div class="danger-zone"><button class="btn link" data-action="redo-draw">Rehacer el sorteo</button></div>`;
  },
};

function familyCard(family, index, locked) {
  const { emoji, color } = styleOf(family);
  const members = membersOf(family.id);
  return `
    <article class="family-card reveal-in" style="--accent:${color}; --delay:${index * 70}ms">
      <header class="family-head">
        <span class="family-emoji" aria-hidden="true">${emoji}</span>
        <h3>${esc(family.name)}</h3>
        <span class="badge">${members.length}</span>
        ${locked ? '' : `
          <button class="icon-btn" data-action="edit-family" data-id="${family.id}" aria-label="Editar familia ${esc(family.name)}">✏️</button>
          <button class="icon-btn" data-action="delete-family" data-id="${family.id}" aria-label="Eliminar familia ${esc(family.name)}">🗑️</button>`}
      </header>
      <ul class="members">
        ${members.map((m) => memberItem(m, locked)).join('') || '<li class="muted small">Sin integrantes todavía.</li>'}
      </ul>
      ${locked ? '' : `<button class="btn dashed" data-action="add-member" data-family="${family.id}">+ Agregar integrante</button>`}
    </article>`;
}

function memberItem(member, locked) {
  const phone = resolveDeliveryPhone(state, member);
  let detail;
  if (member.kind === 'kid' && member.guardianId) {
    const guardian = state.participants.find((p) => p.id === member.guardianId);
    detail = `📲 Recibe ${esc(guardian?.name ?? '—')}`;
  } else {
    detail = phone ? `📱 ${maskPhone(phone)}` : '';
  }
  if (!phone) detail = `<span class="error-text">⚠️ Falta WhatsApp</span>`;
  return `
    <li class="member">
      <span class="avatar ${member.kind === 'kid' ? 'kid' : ''}" aria-hidden="true">${member.kind === 'kid' ? '🧒' : initial(member.name)}</span>
      <div class="member-info"><strong>${esc(member.name)}</strong><small>${detail}</small>${member.description ? `<small class="member-desc">📝 ${esc(member.description)}</small>` : ''}</div>
      ${locked ? '' : `
        <button class="icon-btn sm" data-action="edit-member" data-id="${member.id}" aria-label="Editar ${esc(member.name)}">✏️</button>
        <button class="icon-btn sm" data-action="delete-member" data-id="${member.id}" aria-label="Eliminar ${esc(member.name)}">✕</button>`}
    </li>`;
}

function deliveryItem(d, sent) {
  const extras = d.names.filter((n) => n !== d.ownerName);
  return `
    <li class="delivery ${sent ? 'is-sent' : ''}">
      <span class="avatar lg" aria-hidden="true">${sent ? '✓' : initial(d.ownerName)}</span>
      <div class="delivery-info">
        <strong>${esc(d.ownerName)}</strong>
        <small>${maskPhone(d.phone)}</small>
        ${extras.length ? `<div class="chips">${extras.map((n) => `<span class="chip">🧒 ${esc(n)}</span>`).join('')}</div>` : ''}
      </div>
      <div class="delivery-actions">
        <a class="btn wa" href="${esc(d.waUrl)}" target="_blank" rel="noopener" data-action="send" data-phone="${d.phone}">${WA_ICON}${sent ? 'Reenviar' : 'Enviar'}</a>
        <button class="icon-btn" data-action="copy" data-phone="${d.phone}" aria-label="Copiar mensaje para ${esc(d.ownerName)}">📋</button>
      </div>
    </li>`;
}

/* ---------- Dialogs ---------- */

function confirmDialog(title, text, okLabel = 'Confirmar') {
  const dialog = $('#confirm-dialog');
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  $('#confirm-ok').textContent = okLabel;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true }));
}

let editingFamilyId = null;
function openFamilyDialog(id = null) {
  editingFamilyId = id;
  const family = id ? familyById(id) : null;
  const form = $('#family-form');
  $('#family-dialog-title').textContent = family ? 'Editar familia' : 'Nueva familia';
  form.name.value = family?.name ?? '';
  const selected = family?.styleIndex ?? state.families.length % FAMILY_STYLES.length;
  $('#emoji-picker').innerHTML = FAMILY_STYLES.map(
    (s, i) => `<label style="--accent:${s.color}"><input type="radio" name="styleIndex" value="${i}" ${i === selected ? 'checked' : ''} /><span>${s.emoji}</span></label>`,
  ).join('');
  $('#family-dialog').showModal();
  form.name.focus();
}

let editingMember = { id: null, familyId: null };
function openMemberDialog(familyId, memberId = null) {
  editingMember = { id: memberId, familyId };
  const member = memberId ? state.participants.find((p) => p.id === memberId) : null;
  const form = $('#member-form');
  $('#member-dialog-title').textContent = member ? `Editar a ${member.name}` : `Nuevo integrante · ${familyById(familyId)?.name ?? ''}`;
  form.name.value = member?.name ?? '';
  form.kind.value = member?.kind ?? 'adult';
  form.phone.value = member?.phone ?? '';
  form.description.value = member?.description ?? '';

  const adults = membersOf(familyId).filter((p) => p.kind !== 'kid' && p.id !== memberId);
  $('#guardian-select').innerHTML =
    adults.map((a) => `<option value="${a.id}">${esc(a.name)}${normalizePhone(a.phone ?? '', state.event.countryCode) ? '' : ' (sin WhatsApp)'}</option>`).join('') +
    '<option value="">📱 Otro número (escribirlo)</option>';
  form.guardianId.value = member ? member.guardianId ?? '' : adults[0]?.id ?? '';

  syncMemberForm();
  $('#member-dialog').showModal();
  form.name.focus();
}

function syncMemberForm() {
  const form = $('#member-form');
  const isKid = form.kind.value === 'kid';
  const needsPhone = !isKid || !form.guardianId.value;
  $('#guardian-field').hidden = !isKid;
  $('#phone-field').hidden = !needsPhone;
  $('#phone-field span').textContent = isKid ? 'WhatsApp donde recibirá el resultado' : 'WhatsApp';
  const normalized = normalizePhone(form.phone.value, state.event.countryCode);
  const hint = $('#phone-hint');
  hint.textContent = !form.phone.value
    ? `Sin código de país se usará +${state.event.countryCode}.`
    : normalized
      ? `✓ Se enviará a +${normalized}`
      : '⚠️ Número no válido';
  hint.classList.toggle('error-text', Boolean(form.phone.value) && !normalized);
  form.phone.setCustomValidity('');
}

function saveMember(event) {
  const form = event.target;
  const isKid = form.kind.value === 'kid';
  const guardianId = isKid ? form.guardianId.value : '';
  const phone = guardianId ? '' : form.phone.value.trim();
  if (!guardianId && !normalizePhone(phone, state.event.countryCode)) {
    event.preventDefault();
    form.phone.setCustomValidity('Escribe un número de WhatsApp válido.');
    form.phone.reportValidity();
    return;
  }
  const data = {
    name: form.name.value.trim(),
    kind: isKid ? 'kid' : 'adult',
    phone,
    guardianId,
    description: form.description.value.trim(),
  };
  commit((s) => {
    if (editingMember.id) {
      Object.assign(s.participants.find((p) => p.id === editingMember.id), data);
      if (!isKid) return;
      // A kid can no longer be someone's guardian.
      s.participants.filter((p) => p.guardianId === editingMember.id).forEach((p) => (p.guardianId = ''));
    } else {
      s.participants.push({ id: uid(), familyId: editingMember.familyId, ...data });
    }
  });
  toast(`${data.name} quedó registrado ✓`);
}

/* ---------- Actions ---------- */

async function runDraw() {
  const overlay = $('#draw-overlay');
  const names = state.participants.map((p) => p.name);
  $('#orbit').innerHTML = names
    .map((n, i) => `<span class="orbit-name" style="--i:${i}; --n:${names.length}">${esc(n)}</span>`)
    .join('');
  overlay.hidden = false;

  let assignments;
  try {
    assignments = drawAssignments(state.participants.map((p) => ({ id: p.id, familyId: p.familyId })));
  } catch (error) {
    overlay.hidden = true;
    toast(`No se pudo sortear: ${error.message}`);
    return;
  }

  const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  await new Promise((r) => setTimeout(r, motion ? 2800 : 300));
  overlay.hidden = true;
  commit((s) => {
    s.draw = { createdAt: new Date().toISOString(), assignments, sent: {} };
    s.step = 'send';
  });
  burstConfetti();
  toast('¡Sorteo realizado! 🎉');
}

const ACTIONS = {
  go: (el) => commit((s) => (s.step = el.dataset.step)),
  'add-family': () => openFamilyDialog(),
  'edit-family': (el) => openFamilyDialog(el.dataset.id),
  async 'delete-family'(el) {
    const family = familyById(el.dataset.id);
    const count = membersOf(family.id).length;
    if (!(await confirmDialog(`¿Eliminar la familia ${family.name}?`, count ? `También se eliminarán sus ${count} integrantes.` : 'Esta acción no se puede deshacer.', 'Eliminar'))) return;
    commit((s) => {
      s.families = s.families.filter((f) => f.id !== family.id);
      s.participants = s.participants.filter((p) => p.familyId !== family.id);
    });
  },
  'add-member': (el) => openMemberDialog(el.dataset.family),
  'edit-member'(el) {
    const member = state.participants.find((p) => p.id === el.dataset.id);
    openMemberDialog(member.familyId, member.id);
  },
  async 'delete-member'(el) {
    const member = state.participants.find((p) => p.id === el.dataset.id);
    const wards = state.participants.filter((p) => p.guardianId === member.id);
    const extra = wards.length ? ` ${wards.map((w) => w.name).join(', ')} quedará sin responsable.` : '';
    if (!(await confirmDialog(`¿Eliminar a ${member.name}?`, `Esta acción no se puede deshacer.${extra}`, 'Eliminar'))) return;
    commit((s) => {
      s.participants = s.participants.filter((p) => p.id !== member.id);
      s.participants.filter((p) => p.guardianId === member.id).forEach((p) => (p.guardianId = ''));
    });
  },
  draw: () => runDraw(),
  async 'redo-draw'() {
    const ok = await confirmDialog(
      '¿Rehacer el sorteo?',
      'Los resultados anteriores dejarán de ser válidos. Avísale a tu familia que recibirán un nuevo mensaje.',
      'Rehacer',
    );
    if (ok) commit((s) => { s.draw = null; s.step = 'draw'; });
  },
  'open-sorteo': (el) => openSorteo(el.dataset.id),
  logout() {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.setItem(LOCK_SIGNAL_KEY, String(Date.now()));
    unlocked = false;
    render();
    toast('Sesión cerrada 🔒');
  },
  async 'forgot-password'() {
    const ok = await confirmDialog(
      '¿Borrar todo y crear otro administrador?',
      'Sin la contraseña no hay forma de recuperar los datos: se borrarán el administrador y todos los sorteos de este dispositivo. Los links ya enviados seguirán funcionando.',
      'Borrar todo',
    );
    if (!ok) return;
    resetAdmin(localStorage, [STORAGE_KEY, LEGACY_KEY]);
    db.sorteos = [];
    db.currentId = null;
    state = null;
    render();
  },
  home: () => openSorteo(null),
  'new-sorteo'() {
    const sorteo = createSorteo(db.sorteos.length ? 'Nuevo sorteo' : 'Navidad en Familia');
    db.sorteos.push(sorteo);
    openSorteo(sorteo.id);
    toast('Sorteo creado 🎁');
  },
  'duplicate-sorteo'(el) {
    const copy = duplicateSorteo(db.sorteos.find((s) => s.id === el.dataset.id));
    db.sorteos.push(copy);
    openSorteo(copy.id);
    toast('Sorteo duplicado: revisa los datos y vuelve a sortear 📑');
  },
  async 'delete-sorteo'(el) {
    const sorteo = db.sorteos.find((s) => s.id === el.dataset.id);
    const ok = await confirmDialog(
      `¿Eliminar «${sorteo.event.name || 'Sin nombre'}»?`,
      'Se eliminarán sus familias y resultados. Los links ya enviados seguirán mostrando su resultado.',
      'Eliminar',
    );
    if (!ok) return;
    db.sorteos = db.sorteos.filter((s) => s.id !== sorteo.id);
    openSorteo(db.currentId === sorteo.id ? null : db.currentId);
  },
  send(el) {
    // Let the browser follow the link first; re-render afterwards.
    setTimeout(() => commit((s) => (s.draw.sent = { ...s.draw.sent, [el.dataset.phone]: true })), 400);
  },
  async copy(el) {
    const delivery = buildDeliveries(state, state.draw.assignments, appBaseUrl()).find((d) => d.phone === el.dataset.phone);
    try {
      await navigator.clipboard.writeText(delivery.text);
      toast('Mensaje copiado 📋');
    } catch {
      toast('No se pudo copiar el mensaje');
    }
  },
};

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

/* ---------- Wiring ---------- */

document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (el && !el.disabled) ACTIONS[el.dataset.action]?.(el, event);
  if (event.target.matches('[data-close]')) event.target.closest('dialog').close();
  if (event.target instanceof HTMLDialogElement) event.target.close(); // backdrop click
});

$('#view').addEventListener('input', (event) => {
  const field = event.target.dataset.field;
  if (!field) return;
  commit((s) => (s.event[field] = event.target.value), { rerender: false });
  renderStepper();
});

// Keep every open tab consistent with the others.
window.addEventListener('storage', (event) => {
  if (event.key === LOCK_SIGNAL_KEY && unlocked) {
    sessionStorage.removeItem(SESSION_KEY);
    unlocked = false;
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    render();
    return;
  }
  // Admin created, changed or wiped elsewhere (key null = storage cleared): drop this
  // tab's session and in-memory data so stale sorteos are never written back.
  if (event.key === AUTH_KEY || event.key === null) {
    sessionStorage.removeItem(SESSION_KEY);
    location.reload();
  }
});

$('#view').addEventListener('submit', (event) => {
  if (event.target.id !== 'auth-form') return;
  event.preventDefault();
  submitAuth(event.target);
});

$('#family-form').addEventListener('submit', (event) => {
  const form = event.target;
  const name = form.name.value.trim();
  if (!name) return event.preventDefault();
  const styleIndex = Number(form.styleIndex.value);
  commit((s) => {
    if (editingFamilyId) Object.assign(s.families.find((f) => f.id === editingFamilyId), { name, styleIndex });
    else s.families.push({ id: uid(), name, styleIndex });
  });
});

const memberForm = $('#member-form');
memberForm.addEventListener('submit', saveMember);
memberForm.addEventListener('input', syncMemberForm);
memberForm.addEventListener('change', syncMemberForm);

createSnow($('#snow'));
createGarland($('#garland'));
render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
