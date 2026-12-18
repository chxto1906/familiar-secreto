/**
 * Encodes a draw result into a URL-safe token for the reveal link.
 *
 * This is obfuscation, not encryption: it keeps the receiver's name out of
 * plain sight (in the WhatsApp text and the URL) so the organizer does not see
 * it by accident. A checksum rejects truncated or edited links.
 */

const LEGACY_VERSION = 'v1.';
const KEY = new TextEncoder().encode('familiar-secreto:navidad:🎄');

function fnv1a(bytes) {
  let hash = 0x811c9dc5;
  for (const b of bytes) {
    hash ^= b;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function xor(bytes) {
  return bytes.map((b, i) => b ^ KEY[i % KEY.length]);
}

function toBase64Url(bytes) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

// v2 (current): fields joined by a separator, 2-byte checksum. Much shorter.
// v1 (legacy): JSON with a 4-byte checksum. Still decoded so old links work.
const COMPACT_VERSION = '2.';
const FIELDS = ['g', 'r', 'h', 'e', 'b', 'd'];
const SEPARATOR = '\u001f';

function pack(body, sumBytes) {
  const sum = fnv1a(body);
  const packed = new Uint8Array(sumBytes + body.length);
  for (let i = 0; i < sumBytes; i++) packed[i] = (sum >>> (8 * (sumBytes - 1 - i))) & 0xff;
  packed.set(body, sumBytes);
  return toBase64Url(xor(packed));
}

function unpack(text, sumBytes) {
  const packed = xor(fromBase64Url(text));
  if (packed.length <= sumBytes) return null;
  let sum = 0;
  for (let i = 0; i < sumBytes; i++) sum = (sum * 256) + packed[i];
  const body = packed.slice(sumBytes);
  const expected = fnv1a(body) % 2 ** (8 * sumBytes);
  return expected === sum ? new TextDecoder().decode(body) : null;
}

export function encodePayload(data) {
  const values = FIELDS.map((key) => String(data[key] ?? '').replaceAll(SEPARATOR, ' '));
  while (values.length && !values[values.length - 1]) values.pop();
  return COMPACT_VERSION + pack(new TextEncoder().encode(values.join(SEPARATOR)), 2);
}

/** @returns {object | null} the original data, or null for any invalid token. */
export function decodePayload(token) {
  try {
    if (typeof token !== 'string') return null;
    if (token.startsWith(LEGACY_VERSION)) {
      const json = unpack(token.slice(LEGACY_VERSION.length), 4);
      return json === null ? null : JSON.parse(json);
    }
    if (!token.startsWith(COMPACT_VERSION)) return null;
    const text = unpack(token.slice(COMPACT_VERSION.length), 2);
    if (text === null) return null;
    const values = text.split(SEPARATOR);
    return Object.fromEntries(FIELDS.map((key, i) => [key, values[i]]).filter(([, value]) => value));
  } catch {
    return null;
  }
}
