/**
 * Local admin lock (no backend).
 *
 * The password is stored only as a salted PBKDF2-SHA256 hash. This protects the
 * organizer's device from casual access; it is not server-grade security,
 * because the data and the hash live in the same browser.
 */

export const AUTH_KEY = 'familiar-secreto:auth';
const ITERATIONS = 210_000;
const MIN_USERNAME = 3;
const MIN_PASSWORD = 6;

export class AuthError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
  }
}

const normalizeUsername = (username) => String(username ?? '').trim().toLowerCase();

function toBase64(bytes) {
  let binary = '';
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(text) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return toBase64(bits);
}

function readRecord(storage) {
  try {
    const record = JSON.parse(storage.getItem(AUTH_KEY));
    return record?.hash && record?.salt ? record : null;
  } catch {
    return null;
  }
}

export function hasAdmin(storage = globalThis.localStorage) {
  return readRecord(storage) !== null;
}

export function adminName(storage = globalThis.localStorage) {
  return readRecord(storage)?.displayName ?? '';
}

export async function createAdmin(username, password, storage = globalThis.localStorage) {
  if (hasAdmin(storage)) throw new AuthError('ADMIN_EXISTS', 'An admin already exists.');
  if (normalizeUsername(username).length < MIN_USERNAME) {
    throw new AuthError('USERNAME_SHORT', `Username needs at least ${MIN_USERNAME} characters.`);
  }
  if (String(password ?? '').length < MIN_PASSWORD) {
    throw new AuthError('PASSWORD_SHORT', `Password needs at least ${MIN_PASSWORD} characters.`);
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const record = {
    username: normalizeUsername(username),
    displayName: String(username).trim(),
    salt: toBase64(salt),
    hash: await derive(password, salt, ITERATIONS),
    iterations: ITERATIONS,
  };
  storage.setItem(AUTH_KEY, JSON.stringify(record));
}

export async function verifyAdmin(username, password, storage = globalThis.localStorage) {
  const record = readRecord(storage);
  if (!record || !password) return false;
  const hash = await derive(password, fromBase64(record.salt), record.iterations);
  // Compare both fields fully so timing does not reveal which one failed.
  const sameUser = normalizeUsername(username) === record.username;
  const sameHash = hash === record.hash;
  return sameUser && sameHash;
}

/** Forgotten password: wipes the admin and the given data keys, so the lock cannot be bypassed. */
export function resetAdmin(storage = globalThis.localStorage, dataKeys = []) {
  storage.removeItem(AUTH_KEY);
  for (const key of dataKeys) storage.removeItem(key);
}
