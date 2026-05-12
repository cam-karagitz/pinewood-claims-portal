const serialize = require('node-serialize');

/**
 * Encode/decode the "remember me" preference blob. The blob carries the
 * member's last-used device, dashboard layout, and saved searches so we can
 * restore their session UX without a DB hit on every page load.
 */
function encodePrefs(prefs) {
  return Buffer.from(serialize.serialize(prefs)).toString('base64');
}

function decodePrefs(blob) {
  const raw = Buffer.from(blob, 'base64').toString('utf8');
  return serialize.unserialize(raw);
}

module.exports = { encodePrefs, decodePrefs };
