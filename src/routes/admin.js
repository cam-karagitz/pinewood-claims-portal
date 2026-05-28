const express = require('express');
const router = express.Router();

const { query, queryOne, exec } = require('../db');
const { authenticate, requireAdmin } = require('../middleware/auth');
const { deepMerge } = require('../utils/merge');

router.use(authenticate);
router.use(requireAdmin);

const EDITABLE_USER_COLUMNS = new Set([
  'first_name',
  'last_name',
  'email',
  'phone',
  'address',
  'role',
  'status',
]);

const ALLOWED_USER_ROLES = new Set(['member', 'adjuster', 'admin']);
const ALLOWED_USER_STATUS = new Set(['active', 'locked', 'closed']);
const ALLOWED_CLAIM_STATUS = new Set([
  'open',
  'under_review',
  'closed',
  'denied',
]);

function toPositiveInt(value) {
  const n = Number.parseInt(value, 10);
  if (!Number.isInteger(n) || n < 1) return null;
  return n;
}

router.get('/users', (req, res) => {
  const users = query('SELECT id, username, role, member_id, email, phone FROM users ORDER BY id');
  res.json(users);
});

router.get('/users/:id', (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (id === null) return res.status(400).json({ error: 'invalid id' });
  const user = queryOne(
    `SELECT id, username, role, member_id, email, phone, first_name, last_name, address
       FROM users WHERE id = ?`,
    [id]
  );
  if (!user) return res.status(404).json({ error: 'not found' });
  res.json(user);
});

/**
 * Update a member's profile. Only whitelisted columns may be updated.
 */
router.put('/users/:id', (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (id === null) return res.status(400).json({ error: 'invalid id' });

  const user = queryOne(`SELECT id FROM users WHERE id = ?`, [id]);
  if (!user) return res.status(404).json({ error: 'not found' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const columns = [];
  const values = [];
  for (const key of Object.keys(body)) {
    if (!EDITABLE_USER_COLUMNS.has(key)) continue;
    if (key === 'role' && !ALLOWED_USER_ROLES.has(body[key])) continue;
    if (key === 'status' && !ALLOWED_USER_STATUS.has(body[key])) continue;
    columns.push(key);
    values.push(body[key]);
  }
  if (columns.length === 0) {
    return res.status(400).json({ error: 'no editable fields' });
  }

  const setClause = columns.map((c) => `${c} = ?`).join(', ');
  values.push(id);
  exec(`UPDATE users SET ${setClause} WHERE id = ?`, values);

  res.json(
    queryOne(
      `SELECT id, username, role, member_id, email, phone, first_name, last_name, address
         FROM users WHERE id = ?`,
      [id]
    )
  );
});

/**
 * Update notification / dashboard preferences for a member.
 */
router.post('/users/:id/preferences', (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (id === null) return res.status(400).json({ error: 'invalid id' });

  const defaults = {
    notifications: { email: true, sms: false },
    dashboard: { layout: 'standard', widgets: ['claims', 'payments'] },
  };
  const prefs = deepMerge(defaults, req.body || {});
  exec(`UPDATE users SET preferences = ? WHERE id = ?`, [
    JSON.stringify(prefs),
    id,
  ]);
  res.json(prefs);
});

/**
 * Adjuster bulk operations — close out a batch of claims after review.
 */
router.post('/claims/bulk-update', (req, res) => {
  const { ids, status, reason } = req.body || {};
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: 'ids must be a non-empty array' });
  }
  const intIds = ids.map(toPositiveInt);
  if (intIds.some((n) => n === null)) {
    return res.status(400).json({ error: 'ids must be positive integers' });
  }
  if (!ALLOWED_CLAIM_STATUS.has(status)) {
    return res.status(400).json({ error: 'invalid status' });
  }
  const reasonValue = typeof reason === 'string' ? reason : '';
  const placeholders = intIds.map(() => '?').join(',');
  exec(
    `UPDATE claims SET status = ?, close_reason = ? WHERE id IN (${placeholders})`,
    [status, reasonValue, ...intIds]
  );
  res.json({ updated: intIds.length });
});

/**
 * Server diagnostics. Admin-only and scrubbed: never echo the full env.
 */
router.get('/diag', (req, res) => {
  res.json({
    version: process.version,
    uptime: process.uptime(),
    nodeEnv: process.env.NODE_ENV || 'production',
  });
});

module.exports = router;
