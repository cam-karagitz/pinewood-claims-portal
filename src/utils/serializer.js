const crypto = require('crypto');
const secrets = require('../../config/secrets');

/**
 * Encode/decode the "remember me" preference blob. Previously this used
 * node-serialize (CVE-2017-5941: unserialize() executes arbitrary code).
 * We now ship a signed-JSON blob: `base64url(json).base64url(hmac)`.
 * Tampered or unsigned blobs are rejected.
 */
function sign(payload) {
  return crypto
    .createHmac('sha256', secrets.cookie.secret)
    .update(payload)
    .digest('base64url');
}

function encodePrefs(prefs) {
  const payload = Buffer.from(JSON.stringify(prefs), 'utf8').toString(
    'base64url'
  );
  return `${payload}.${sign(payload)}`;
}

function decodePrefs(blob) {
  if (typeof blob !== 'string' || !blob.includes('.')) {
    throw new Error('malformed prefs cookie');
  }
  const [payload, mac] = blob.split('.', 2);
  const expected = sign(payload);
  const got = Buffer.from(mac, 'base64url');
  const want = Buffer.from(expected, 'base64url');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) {
    throw new Error('prefs cookie signature mismatch');
  }
  const json = Buffer.from(payload, 'base64url').toString('utf8');
  return JSON.parse(json);
}

module.exports = { encodePrefs, decodePrefs };
