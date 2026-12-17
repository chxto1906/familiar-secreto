/**
 * Encodes a draw result into a URL-safe token for the reveal link.
 *
 * This is obfuscation, not encryption: it keeps the receiver's name out of
 * plain sight (in the WhatsApp text and the URL) so the organizer does not see
 * it by accident. A checksum rejects truncated or edited links.
 */

const VERSION = 'v1.';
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

export function encodePayload(data) {
  const body = new TextEncoder().encode(JSON.stringify(data));
  const sum = fnv1a(body);
  const packed = new Uint8Array(4 + body.length);
  new DataView(packed.buffer).setUint32(0, sum);
  packed.set(body, 4);
  return VERSION + toBase64Url(xor(packed));
}

/** @returns {object | null} the original data, or null for any invalid token. */
export function decodePayload(token) {
  try {
    if (typeof token !== 'string' || !token.startsWith(VERSION)) return null;
    const packed = xor(fromBase64Url(token.slice(VERSION.length)));
    if (packed.length < 5) return null;
    const sum = new DataView(packed.buffer, packed.byteOffset).getUint32(0);
    const body = packed.slice(4);
    if (fnv1a(body) !== sum) return null;
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return null;
  }
}
