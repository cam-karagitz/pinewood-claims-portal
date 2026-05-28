/**
 * Encode/decode the "remember me" preference blob. The blob carries the
 * member's last-used device, dashboard layout, and saved searches so we can
 * restore their session UX without a DB hit on every page load.
 *
 * Stored as plain JSON inside a base64 envelope. Only a fixed allowlist of
 * keys is honoured on decode so a tampered cookie cannot inject arbitrary
 * structure.
 */
const ALLOWED_KEYS = ['device', 'layout', 'savedSearches'];

function encodePrefs(prefs) {
  const clean = {};
  for (const k of ALLOWED_KEYS) {
    if (prefs && Object.prototype.hasOwnProperty.call(prefs, k)) {
      clean[k] = prefs[k];
    }
  }
  return Buffer.from(JSON.stringify(clean), 'utf8').toString('base64');
}

function decodePrefs(blob) {
  if (typeof blob !== 'string' || blob.length > 4096) {
    throw new Error('invalid prefs blob');
  }
  const raw = Buffer.from(blob, 'base64').toString('utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('invalid prefs payload');
  }
  const clean = {};
  for (const k of ALLOWED_KEYS) {
    if (Object.prototype.hasOwnProperty.call(parsed, k)) {
      clean[k] = parsed[k];
    }
  }
  return clean;
}

module.exports = { encodePrefs, decodePrefs };
