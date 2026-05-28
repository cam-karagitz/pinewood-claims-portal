const express = require('express');
const router = express.Router();

const { query, queryOne, exec } = require('../db');
const { authenticate, requireLogin, requireAdmin } = require('../middleware/auth');
const { deepMerge } = require('../utils/merge');

router.use(authenticate);
router.use(requireLogin);
router.use(requireAdmin);

const SAFE_USER_COLUMNS =
  'id, username, email, full_name, role, status';

const USER_UPDATABLE = new Set(['username', 'email', 'full_name', 'status']);

router.get('/users', (req, res) => {
  const users = query(`SELECT ${SAFE_USER_COLUMNS} FROM users ORDER BY id`);
  res.json(users);
});

router.get('/users/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'bad id' });
  const user = queryOne(`SELECT ${SAFE_USER_COLUMNS} FROM users WHERE id = ?`, [id]);
  if (!user) return res.status(404).json({ error: 'not found' });
  res.json(user);
});

/**
 * Update a member's profile. Only an explicit allowlist of columns may be
 * changed here; password changes go through the dedicated reset flow so they
 * are always bcrypt-hashed and audit-logged.
 */
router.put('/users/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'bad id' });

  const updates = {};
  for (const k of Object.keys(req.body || {})) {
    if (USER_UPDATABLE.has(k)) updates[k] = req.body[k];
  }
  if (!Object.keys(updates).length) {
    return res.status(400).json({ error: 'no updatable fields' });
  }

  const cols = Object.keys(updates);
  const setClause = cols.map((k) => `${k} = ?`).join(', ');
  const params = cols.map((k) => updates[k]);
  params.push(id);

  exec(`UPDATE users SET ${setClause} WHERE id = ?`, params);
  res.json(queryOne(`SELECT ${SAFE_USER_COLUMNS} FROM users WHERE id = ?`, [id]));
});

/**
 * Update notification / dashboard preferences for a member.
 */
router.post('/users/:id/preferences', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'bad id' });

  const defaults = {
    notifications: { email: true, sms: false },
    dashboard: { layout: 'standard', widgets: ['claims', 'payments'] },
  };
  const prefs = deepMerge(defaults, req.body || {});
  exec(
    `UPDATE users SET preferences = ? WHERE id = ?`,
    [JSON.stringify(prefs), id]
  );
  res.json(prefs);
});

/**
 * Adjuster bulk operations — close out a batch of claims after review.
 */
router.post('/claims/bulk-update', (req, res) => {
  const { ids, status, reason } = req.body || {};
  if (!Array.isArray(ids) || !ids.length) {
    return res.status(400).json({ error: 'ids required' });
  }
  const intIds = ids.map((v) => parseInt(v, 10));
  if (intIds.some((n) => !Number.isInteger(n) || n < 1)) {
    return res.status(400).json({ error: 'invalid id in list' });
  }
  if (typeof status !== 'string' || !status) {
    return res.status(400).json({ error: 'status required' });
  }
  const reasonStr = typeof reason === 'string' ? reason : '';

  const placeholders = intIds.map(() => '?').join(',');
  const params = [status, reasonStr, ...intIds];
  exec(
    `UPDATE claims SET status = ?, close_reason = ? WHERE id IN (${placeholders})`,
    params
  );
  res.json({ updated: intIds.length });
});

/**
 * Server diagnostics — used by ops to confirm the box is healthy. Never
 * exposes process.env or the working directory.
 */
router.get('/diag', (req, res) => {
  res.json({
    status: 'ok',
    nodeMajor: process.versions.node.split('.')[0],
    uptime: process.uptime(),
  });
});

module.exports = router;
