/**
 * Normalizes a phone number to the digits-only international format wa.me expects.
 * Local numbers get the default country code; leading trunk zeros are dropped.
 *
 * @returns {string | null} e.g. "56912345678", or null when implausible.
 */
export function normalizePhone(raw, defaultCountryCode = '') {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/\d/.test(trimmed) || /[a-z]/i.test(trimmed)) return null;

  let digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) {
    // already international
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else {
    const code = String(defaultCountryCode).replace(/\D/g, '');
    digits = code + digits.replace(/^0+/, '');
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/** "56912345678" -> "+56 ••• ••• 678" */
export function maskPhone(digits) {
  if (!digits) return '';
  const code = digits.length > 9 ? digits.slice(0, digits.length - 9) : '';
  return `${code ? `+${code} ` : ''}••• ••• ${digits.slice(-3)}`;
}
