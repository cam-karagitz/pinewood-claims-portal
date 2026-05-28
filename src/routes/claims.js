const express = require('express');
const router = express.Router();

const { query, queryOne, exec } = require('../db');
const {
  authenticate,
  requireLogin,
  canAccessClaim,
} = require('../middleware/auth');

router.use(authenticate);

const ALLOWED_STATUS = new Set(['open', 'under_review', 'closed', 'denied']);
const ALLOWED_SORT_COLUMNS = new Set([
  'filed_at',
  'loss_date',
  'status',
  'reserve_amount',
  'paid_amount',
  'claim_number',
]);

function toPositiveInt(value) {
  const n = Number.parseInt(value, 10);
  if (!Number.isInteger(n) || n < 1) return null;
  return n;
}

/**
 * Search claims by claimant name, claim number, or VIN.
 */
router.get('/search', requireLogin, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'filed_at';
  const sort = ALLOWED_SORT_COLUMNS.has(sortRaw) ? sortRaw : 'filed_at';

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
    if (!ALLOWED_STATUS.has(status)) {
      return res.status(400).send('invalid status');
    }
    sql += ` AND c.status = ?`;
    params.push(status);
  }
  if (req.user.role === 'member') {
    sql += ` AND c.member_id = ?`;
    params.push(req.user.memberId);
  }
  sql += ` ORDER BY ${sort} DESC LIMIT 50`;

  const results = query(sql, params);
  res.render('search', { q, status, results, user: req.user });
});

/**
 * Claim detail. Ownership-gated via canAccessClaim.
 */
router.get('/:id', requireLogin, (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (id === null) return res.status(400).send('invalid id');

  const claim = queryOne(`SELECT * FROM claims WHERE id = ?`, [id]);
  if (!claim) return res.status(404).send('Claim not found');
  if (!canAccessClaim(req.user, claim)) return res.status(403).send('forbidden');

  const notes = query(
    `SELECT n.*, u.username FROM claim_notes n
     LEFT JOIN users u ON u.id = n.author_id
     WHERE n.claim_id = ? ORDER BY n.created_at DESC`,
    [id]
  );
  const member = queryOne(`SELECT * FROM users WHERE member_id = ?`, [
    claim.member_id,
  ]);

  res.render('claim', { claim, notes, member, user: req.user });
});

/**
 * Add a note to a claim. Ownership-gated.
 */
router.post('/:id/notes', requireLogin, (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (id === null) return res.status(400).send('invalid id');

  const claim = queryOne(`SELECT * FROM claims WHERE id = ?`, [id]);
  if (!claim) return res.status(404).send('Claim not found');
  if (!canAccessClaim(req.user, claim)) return res.status(403).send('forbidden');

  const body = typeof req.body.body === 'string' ? req.body.body : '';
  exec(
    `INSERT INTO claim_notes (claim_id, author_id, body, created_at)
     VALUES (?, ?, ?, datetime('now'))`,
    [id, req.user.id, body]
  );
  res.redirect(`/claims/${id}`);
});

/**
 * JSON API. Auth and ownership are mandatory.
 */
router.get('/api/:id', requireLogin, (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (id === null) return res.status(400).json({ error: 'invalid id' });

  const claim = queryOne(`SELECT * FROM claims WHERE id = ?`, [id]);
  if (!claim) return res.status(404).json({ error: 'not found' });
  if (!canAccessClaim(req.user, claim))
    return res.status(403).json({ error: 'forbidden' });

  const member = queryOne(`SELECT * FROM users WHERE member_id = ?`, [
    claim.member_id,
  ]);
  res.json({ claim, member });
});

module.exports = router;
