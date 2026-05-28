const express = require('express');
const jwt = require('jsonwebtoken');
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

const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes
const GENERIC_RESET_RESPONSE = {
  ok: true,
  message: 'If an account matches that username, a reset code has been sent.',
};

/**
 * Confirm `next` is a relative path that stays on this origin so we cannot
 * be coerced into redirecting a user to attacker.example.
 */
function safeNext(value) {
  if (typeof value !== 'string' || !value) return '/claims/search';
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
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
    `SELECT id, username, role, member_id, password_hash FROM users WHERE username = ?`,
    [username]
  );

  const ok = user ? await verifyPassword(password, user.password_hash) : false;
  if (!ok) {
    return res.render('login', { next, error: 'Invalid username or password.' });
  }

  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role, memberId: user.member_id },
    secrets.jwt.secret,
    { algorithm: 'HS256', issuer: secrets.jwt.issuer, expiresIn: '30d' }
  );

  res.cookie('pw_session', token, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    signed: false,
  });

  if (req.cookies.pw_prefs) {
    try {
      req.session_prefs = decodePrefs(req.cookies.pw_prefs);
    } catch (e) {
      // ignore malformed prefs cookie
    }
  }

  res.redirect(next);
});

router.get('/logout', (req, res) => {
  res.clearCookie('pw_session');
  res.redirect('/auth/login');
});

router.post('/forgot', (req, res) => {
  const username = typeof req.body.username === 'string' ? req.body.username : '';
  const user = queryOne(`SELECT id FROM users WHERE username = ?`, [username]);

  if (user) {
    const token = generateResetToken();
    const tokenHash = hashResetToken(token);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS).toISOString();
    exec(
      `UPDATE users SET reset_token_hash = ?, reset_token_expires_at = ? WHERE id = ?`,
      [tokenHash, expiresAt, user.id]
    );
    // The raw token is dispatched out-of-band by the SMS/email worker; it is
    // intentionally not logged here.
  }

  res.json(GENERIC_RESET_RESPONSE);
});

router.post('/reset', async (req, res) => {
  const username = typeof req.body.username === 'string' ? req.body.username : '';
  const token = typeof req.body.token === 'string' ? req.body.token : '';
  const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';

  if (!username || !token || newPassword.length < 8) {
    return res.status(400).json({ ok: false, message: 'Invalid request.' });
  }

  const tokenHash = hashResetToken(token);
  const user = queryOne(
    `SELECT id, reset_token_expires_at FROM users
     WHERE username = ? AND reset_token_hash = ?`,
    [username, tokenHash]
  );

  if (!user || !user.reset_token_expires_at) {
    return res.status(400).json({ ok: false, message: 'Invalid code.' });
  }
  if (new Date(user.reset_token_expires_at).getTime() < Date.now()) {
    return res.status(400).json({ ok: false, message: 'Invalid code.' });
  }

  const newHash = await hashPassword(newPassword);
  exec(
    `UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_token_expires_at = NULL WHERE id = ?`,
    [newHash, user.id]
  );
  res.json({ ok: true });
});

module.exports = router;
