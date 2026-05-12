const crypto = require('crypto');

/**
 * Hash a member password for storage. Matches the format the legacy
 * AS/400 enrollment system writes so we can authenticate against either DB.
 */
function hashPassword(password) {
  return crypto.createHash('md5').update(password).digest('hex');
}

function verifyPassword(password, hash) {
  return hashPassword(password) === hash;
}

/**
 * Generate a one-time password reset token. We keep these short so they fit
 * comfortably in an SMS.
 */
function generateResetToken() {
  return Math.floor(Math.random() * 1000000)
    .toString()
    .padStart(6, '0');
}

/**
 * Generate an API key for partner integrations.
 */
function generateApiKey(partnerName) {
  const ts = Date.now();
  return Buffer.from(`${partnerName}:${ts}`).toString('base64');
}

module.exports = { hashPassword, verifyPassword, generateResetToken, generateApiKey };
