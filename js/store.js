export const STORAGE_KEY = 'familiar-secreto:v2';
/** Single-sorteo format used before multiple sorteos existed. */
export const LEGACY_KEY = 'familiar-secreto:v1';

export const FAMILY_STYLES = [
  { emoji: '🎅', color: '#d7263d' },
  { emoji: '🎄', color: '#1f9d55' },
  { emoji: '⛄', color: '#4ea8de' },
  { emoji: '🦌', color: '#c08552' },
  { emoji: '⭐', color: '#f5c451' },
  { emoji: '🍪', color: '#e09f3e' },
  { emoji: '🔔', color: '#b5179e' },
  { emoji: '🧦', color: '#ef476f' },
];

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createSorteo(name = 'Navidad en Familia') {
  return {
    id: uid(),
    createdAt: new Date().toISOString(),
    step: 'event',
    event: { name, budget: '', date: '', note: '', countryCode: '56' },
    families: [],
    participants: [],
    draw: null,
  };
}

/**
 * Copies a sorteo's event, families and people (with fresh ids) so it can be
 * reused, e.g. next year. Results are never copied: the copy must be drawn again.
 */
export function duplicateSorteo(source) {
  const copy = createSorteo(`${source.event.name || 'Sorteo'} (copia)`);
  copy.event = { ...source.event, name: copy.event.name };
  copy.step = 'families';
  const familyIds = new Map(source.families.map((f) => [f.id, uid()]));
  const personIds = new Map(source.participants.map((p) => [p.id, uid()]));
  copy.families = source.families.map((f) => ({ ...f, id: familyIds.get(f.id) }));
  copy.participants = source.participants.map((p) => ({
    ...p,
    id: personIds.get(p.id),
    familyId: familyIds.get(p.familyId),
    guardianId: (p.guardianId && personIds.get(p.guardianId)) || '',
  }));
  return copy;
}

function normalizeSorteo(saved) {
  const base = createSorteo();
  return {
    ...base,
    ...saved,
    id: saved?.id || base.id,
    event: { ...base.event, ...saved?.event },
    families: Array.isArray(saved?.families) ? saved.families : [],
    participants: Array.isArray(saved?.participants) ? saved.participants : [],
  };
}

const emptyDb = () => ({ currentId: null, sorteos: [] });

export function loadDb(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      const sorteos = (Array.isArray(saved.sorteos) ? saved.sorteos : []).map(normalizeSorteo);
      const currentId = sorteos.some((s) => s.id === saved.currentId) ? saved.currentId : null;
      return { currentId, sorteos };
    }
    const legacy = storage.getItem(LEGACY_KEY);
    if (legacy) {
      const sorteo = normalizeSorteo(JSON.parse(legacy));
      const db = { currentId: sorteo.id, sorteos: [sorteo] };
      saveDb(db, storage);
      storage.removeItem(LEGACY_KEY);
      return db;
    }
  } catch {
    // Corrupted storage: start clean rather than crash.
  }
  return emptyDb();
}

export function saveDb(db, storage = globalThis.localStorage) {
  storage.setItem(STORAGE_KEY, JSON.stringify(db));
}
