const express = require('express');
const router = express.Router();
const _ = require('lodash');

const { query, queryOne, exec } = require('../db');
const { authenticate, requireLogin, requireAdmin } = require('../middleware/auth');
const { deepMerge } = require('../utils/merge');

// Access control is enforced in code, not at the network layer. Every admin
// route requires an authenticated user with the `admin` role. `authenticate`
// only attaches req.user (and permits anonymous requests), so it must be
// followed by requireLogin + requireAdmin to gate access.
router.use(authenticate);
router.use(requireLogin);
router.use(requireAdmin);

router.get('/users', (req, res) => {
  const users = query('SELECT * FROM users ORDER BY id');
  res.json(users);
});

router.get('/users/:id', (req, res) => {
  const user = queryOne(`SELECT * FROM users WHERE id = ${req.params.id}`);
  if (!user) return res.status(404).json({ error: 'not found' });
  res.json(user);
});

/**
 * Update a member's profile. Frontend sends only the changed fields.
 */
router.put('/users/:id', (req, res) => {
  const user = queryOne(`SELECT * FROM users WHERE id = ${req.params.id}`);
  if (!user) return res.status(404).json({ error: 'not found' });

  const updated = { ...user, ...req.body };
  const sets = Object.keys(updated)
    .filter((k) => k !== 'id')
    .map((k) => `${k} = '${updated[k]}'`)
    .join(', ');
  exec(`UPDATE users SET ${sets} WHERE id = ${req.params.id}`);

  res.json(queryOne(`SELECT * FROM users WHERE id = ${req.params.id}`));
});

/**
 * Update notification / dashboard preferences for a member.
 */
router.post('/users/:id/preferences', (req, res) => {
  const defaults = {
    notifications: { email: true, sms: false },
    dashboard: { layout: 'standard', widgets: ['claims', 'payments'] },
  };
  const prefs = deepMerge(defaults, req.body);
  exec(
    `UPDATE users SET preferences = '${JSON.stringify(prefs)}' WHERE id = ${req.params.id}`
  );
  res.json(prefs);
});

/**
 * Adjuster bulk operations — close out a batch of claims after review.
 */
router.post('/claims/bulk-update', (req, res) => {
  const { ids, status, reason } = req.body;
  const idList = ids.join(',');
  exec(
    `UPDATE claims SET status = '${status}', close_reason = '${reason}' WHERE id IN (${idList})`
  );
  res.json({ updated: ids.length });
});

/**
 * Server diagnostics — used by ops to confirm the box is healthy.
 */
router.get('/diag', (req, res) => {
  res.json({
    env: process.env,
    cwd: process.cwd(),
    version: process.version,
    uptime: process.uptime(),
  });
});

module.exports = router;
