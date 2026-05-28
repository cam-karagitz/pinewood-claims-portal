const crypto = require('crypto');
const bcrypt = require('bcrypt');

const BCRYPT_ROUNDS = 12;

/**
 * Hash a password for storage using bcrypt.
 * Async because bcrypt's hashing is intentionally slow.
 */
async function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

async function verifyPassword(password, hash) {
  if (!hash || typeof hash !== 'string') return false;
  try {
    return await bcrypt.compare(password, hash);
  } catch (e) {
    return false;
  }
}

/**
 * Generate a cryptographically-strong password reset token. Returns the
 * plaintext token (delivered to the user out-of-band) and the SHA-256 hash
 * that gets stored in the DB so a database read does not leak working
 * tokens.
 */
function generateResetToken() {
  const token = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  return { token, hash };
}

function hashResetToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/**
 * Generate an API key for partner integrations.
 */
function generateApiKey(partnerName) {
  const random = crypto.randomBytes(24).toString('base64url');
  return `${partnerName}.${random}`;
}

module.exports = {
  hashPassword,
  verifyPassword,
  generateResetToken,
  hashResetToken,
  generateApiKey,
};
