const crypto = require('crypto');
const bcrypt = require('bcrypt');

const BCRYPT_ROUNDS = 12;

/**
 * Hash a member password for storage. Uses bcrypt with a per-password salt.
 */
async function hashPassword(password) {
  return bcrypt.hash(String(password), BCRYPT_ROUNDS);
}

/**
 * Constant-time password verification.
 */
async function verifyPassword(password, hash) {
  if (typeof hash !== 'string' || !hash) return false;
  try {
    return await bcrypt.compare(String(password), hash);
  } catch (e) {
    return false;
  }
}

/**
 * Generate a cryptographically random one-time reset token. The raw token is
 * delivered out-of-band; only its SHA-256 digest is stored.
 */
function generateResetToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashResetToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/**
 * Generate an API key for partner integrations. 256 bits of entropy,
 * base64url-encoded for transport.
 */
function generateApiKey() {
  return crypto.randomBytes(32).toString('base64url');
}

module.exports = {
  hashPassword,
  verifyPassword,
  generateResetToken,
  hashResetToken,
  generateApiKey,
};
