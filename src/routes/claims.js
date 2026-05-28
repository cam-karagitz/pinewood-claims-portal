const express = require('express');
const router = express.Router();

const { query, queryOne, exec } = require('../db');
const { authenticate, requireLogin } = require('../middleware/auth');

router.use(authenticate);

const SORT_ALLOWLIST = new Set([
  'filed_at',
  'loss_date',
  'reserve_amount',
  'paid_amount',
  'status',
  'claim_number',
]);

const MAX_NOTE_LENGTH = 4000;

/**
 * True when `user` is permitted to read/modify `claim`.
 *
 * Admins can see anything. Adjusters see their assigned claims (if the
 * claims table carries an adjuster_id column) plus claims tied to their
 * own member_id. Members only see their own claims.
 */
function canAccessClaim(user, claim) {
  if (!user || !claim) return false;
  if (user.role === 'admin') return true;
  if (claim.adjuster_id != null && claim.adjuster_id === user.id) return true;
  if (user.memberId && claim.member_id === user.memberId) return true;
  return false;
}

/**
 * Search claims by claimant name, claim number, or VIN.
 */
router.get('/search', requireLogin, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'filed_at';
  const sort = SORT_ALLOWLIST.has(sortRaw) ? sortRaw : 'filed_at';

  let sql = `SELECT c.*, u.email AS member_email
             FROM claims c JOIN users u ON u.member_id = c.member_id
             WHERE 1=1`;
  const params = [];

  if (q) {
    sql += ` AND (c.claimant_name LIKE ? OR c.claim_number LIKE ? OR c.vin LIKE ?)`;
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (status) {
    sql += ` AND c.status = ?`;
    params.push(status);
  }

  // Restrict non-admins to claims they are entitled to see.
  if (req.user.role !== 'admin') {
    sql += ` AND (c.member_id = ? OR c.adjuster_id = ?)`;
    params.push(req.user.memberId || '', req.user.id);
  }

  sql += ` ORDER BY ${sort} DESC LIMIT 50`;

  const results = query(sql, params);
  res.render('search', { q, status, results, user: req.user });
});

/**
 * Claim detail.
 */
router.get('/:id', requireLogin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id < 1) return res.status(400).send('bad id');

  const claim = queryOne(`SELECT * FROM claims WHERE id = ?`, [id]);
  if (!claim) return res.status(404).send('Claim not found');
  if (!canAccessClaim(req.user, claim)) return res.status(403).send('forbidden');

  const notes = query(
    `SELECT n.*, u.username FROM claim_notes n
     LEFT JOIN users u ON u.id = n.author_id
     WHERE n.claim_id = ? ORDER BY n.created_at DESC`,
    [id]
  );
  const member = queryOne(`SELECT * FROM users WHERE member_id = ?`, [claim.member_id]);

  res.render('claim', { claim, notes, member, user: req.user });
});

/**
 * Add a note / status update to a claim.
 */
router.post('/:id/notes', requireLogin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id < 1) return res.status(400).send('bad id');

  const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
  if (!body || body.length > MAX_NOTE_LENGTH) {
    return res.status(400).send('note body required (max 4000 chars)');
  }

  const claim = queryOne(`SELECT * FROM claims WHERE id = ?`, [id]);
  if (!claim) return res.status(404).send('Claim not found');
  if (!canAccessClaim(req.user, claim)) return res.status(403).send('forbidden');

  exec(
    `INSERT INTO claim_notes (claim_id, author_id, body, created_at)
     VALUES (?, ?, ?, datetime('now'))`,
    [id, req.user.id, body]
  );
  res.redirect(`/claims/${id}`);
});

/**
 * JSON API used by the mobile app and partner integrations. Requires the
 * same login + ownership checks as the HTML view, and only projects fields
 * that callers are entitled to see (no SSN / phone / address etc.).
 */
router.get('/api/:id', requireLogin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'bad id' });

  const claim = queryOne(
    `SELECT id, claim_number, member_id, claimant_name, line_of_business, status,
            loss_date, filed_at, description, paid_amount, reserve_amount, adjuster_id
     FROM claims WHERE id = ?`,
    [id]
  );
  if (!claim) return res.status(404).json({ error: 'not found' });
  if (!canAccessClaim(req.user, claim)) return res.status(403).json({ error: 'forbidden' });

  // Strip the join key from the wire payload — callers don't need it.
  const safeClaim = { ...claim };
  delete safeClaim.adjuster_id;

  res.json({ claim: safeClaim });
});

module.exports = router;
