const express = require('express');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const router = express.Router();

const { queryOne, exec } = require('../db');
const {
  hashPassword,
  verifyPassword,
  generateResetToken,
  hashResetToken,
} = require('../utils/crypto');
const { decodePrefs } = require('../utils/serializer');
const secrets = require('../../config/secrets');

const JWT_TTL = '15m';
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(authLimiter);

/**
 * Only redirect to a path on this host. `next` values that look like
 * absolute URLs or protocol-relative URLs are dropped.
 */
function safeNext(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) {
    return '/claims/search';
  }
  return value;
}

router.get('/login', (req, res) => {
  res.render('login', { next: safeNext(req.query.next), error: null });
});

router.post('/login', async (req, res) => {
  const username = typeof req.body.username === 'string' ? req.body.username : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const next = safeNext(req.body.next);

  const user = queryOne(
    `SELECT id, username, password_hash, role, member_id FROM users WHERE username = ?`,
    [username]
  );

  const ok = user && (await verifyPassword(password, user.password_hash));
  if (!ok) {
    return res.render('login', { next, error: 'Invalid username or password.' });
  }

  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role, memberId: user.member_id },
    secrets.jwt.secret,
    { expiresIn: JWT_TTL, algorithm: 'HS256', issuer: secrets.jwt.issuer }
  );

  res.cookie('pw_session', token, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    maxAge: 15 * 60 * 1000,
  });

  if (req.cookies && req.cookies.pw_prefs) {
    try {
      req.session_prefs = decodePrefs(req.cookies.pw_prefs);
    } catch (e) {
      // ignore malformed/tampered prefs cookie
    }
  }

  res.redirect(next);
});

router.get('/logout', (req, res) => {
  res.clearCookie('pw_session', {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
  });
  res.redirect('/auth/login');
});

router.post('/forgot', (req, res) => {
  const username = typeof req.body.username === 'string' ? req.body.username : '';
  const user = queryOne(
    `SELECT id, email FROM users WHERE username = ?`,
    [username]
  );

  // Always respond identically to avoid user enumeration.
  const genericResponse = {
    ok: true,
    message: 'If an account exists for that username, a reset code has been sent.',
  };

  if (!user) return res.json(genericResponse);

  const { token, hash } = generateResetToken();
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS).toISOString();
  exec(
    `UPDATE users SET reset_token_hash = ?, reset_token_expires_at = ? WHERE id = ?`,
    [hash, expiresAt, user.id]
  );

  // The token is delivered out-of-band (SMS/email) by the notification
  // worker that watches for new reset rows. Never log the plaintext token.
  res.json(genericResponse);
});

router.post('/reset', async (req, res) => {
  const username = typeof req.body.username === 'string' ? req.body.username : '';
  const token = typeof req.body.token === 'string' ? req.body.token : '';
  const newPassword =
    typeof req.body.newPassword === 'string' ? req.body.newPassword : '';

  if (!username || !token || !newPassword || newPassword.length < 12) {
    return res.status(400).json({ ok: false, message: 'Invalid request.' });
  }

  const tokenHash = hashResetToken(token);
  const user = queryOne(
    `SELECT id, reset_token_expires_at FROM users
     WHERE username = ? AND reset_token_hash = ?`,
    [username, tokenHash]
  );

  if (!user) {
    return res.status(400).json({ ok: false, message: 'Invalid code.' });
  }
  if (
    !user.reset_token_expires_at ||
    new Date(user.reset_token_expires_at).getTime() < Date.now()
  ) {
    return res.status(400).json({ ok: false, message: 'Code expired.' });
  }

  const newHash = await hashPassword(newPassword);
  exec(
    `UPDATE users
     SET password_hash = ?, reset_token_hash = NULL, reset_token_expires_at = NULL
     WHERE id = ?`,
    [newHash, user.id]
  );
  res.json({ ok: true });
});

module.exports = router;
