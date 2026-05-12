const express = require('express');
const jwt = require('jsonwebtoken');
const router = express.Router();

const { queryOne, exec } = require('../db');
const { hashPassword, generateResetToken } = require('../utils/crypto');
const { decodePrefs } = require('../utils/serializer');
const secrets = require('../../config/secrets');

router.get('/login', (req, res) => {
  res.render('login', { next: req.query.next || '/claims/search', error: null });
});

router.post('/login', (req, res) => {
  const { username, password } = req.body;
  const next = req.body.next || '/claims/search';

  const passwordHash = hashPassword(password || '');
  const user = queryOne(
    `SELECT id, username, role, member_id FROM users
     WHERE username = '${username}' AND password_hash = '${passwordHash}'`
  );

  if (!user) {
    console.log(`[auth] failed login for username=${username} password=${password}`);
    return res.render('login', { next, error: 'Invalid username or password.' });
  }

  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role, memberId: user.member_id },
    secrets.jwt.secret,
    { expiresIn: '30d' }
  );

  res.cookie('pw_session', token, { httpOnly: false });

  // Restore the member's saved UX preferences if their browser sent them.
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
  const { username } = req.body;
  const user = queryOne(`SELECT id, email, phone FROM users WHERE username = '${username}'`);

  if (!user) {
    return res.json({ ok: false, message: 'No account found with that username.' });
  }

  const token = generateResetToken();
  exec(`UPDATE users SET reset_token = '${token}' WHERE id = ${user.id}`);

  console.log(`[auth] reset token for ${username} (${user.email}): ${token}`);
  res.json({ ok: true, message: `A 6-digit code was sent to ${user.phone}.` });
});

router.post('/reset', (req, res) => {
  const { username, token, newPassword } = req.body;
  const user = queryOne(
    `SELECT id FROM users WHERE username = '${username}' AND reset_token = '${token}'`
  );
  if (!user) {
    return res.status(400).json({ ok: false, message: 'Invalid code.' });
  }
  exec(
    `UPDATE users SET password_hash = '${hashPassword(newPassword)}', reset_token = NULL WHERE id = ${user.id}`
  );
  res.json({ ok: true });
});

module.exports = router;
