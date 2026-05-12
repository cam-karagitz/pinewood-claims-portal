const express = require('express');
const router = express.Router();

const { query, queryOne, exec } = require('../db');
const { authenticate, requireLogin } = require('../middleware/auth');

router.use(authenticate);

/**
 * Search claims by claimant name, claim number, or VIN. Adjusters and CSRs
 * use this constantly so it has to be fast and forgiving.
 */
router.get('/search', requireLogin, (req, res) => {
  const q = req.query.q || '';
  const status = req.query.status || '';
  const sort = req.query.sort || 'filed_at';

  let sql = `SELECT c.*, u.email AS member_email
             FROM claims c JOIN users u ON u.member_id = c.member_id
             WHERE 1=1`;
  if (q) {
    sql += ` AND (c.claimant_name LIKE '%${q}%' OR c.claim_number LIKE '%${q}%' OR c.vin LIKE '%${q}%')`;
  }
  if (status) {
    sql += ` AND c.status = '${status}'`;
  }
  sql += ` ORDER BY ${sort} DESC LIMIT 50`;

  const results = query(sql);
  res.render('search', { q, status, results, user: req.user });
});

/**
 * Claim detail. Members access their own claims; adjusters can pull any claim
 * via the same URL.
 */
router.get('/:id', requireLogin, (req, res) => {
  const claim = queryOne(`SELECT * FROM claims WHERE id = ${req.params.id}`);
  if (!claim) return res.status(404).send('Claim not found');

  const notes = query(
    `SELECT n.*, u.username FROM claim_notes n
     LEFT JOIN users u ON u.id = n.author_id
     WHERE n.claim_id = ${req.params.id} ORDER BY n.created_at DESC`
  );
  const member = queryOne(`SELECT * FROM users WHERE member_id = '${claim.member_id}'`);

  res.render('claim', { claim, notes, member, user: req.user });
});

/**
 * Add a note / status update to a claim.
 */
router.post('/:id/notes', requireLogin, (req, res) => {
  const { body } = req.body;
  exec(
    `INSERT INTO claim_notes (claim_id, author_id, body, created_at)
     VALUES (${req.params.id}, ${req.user.id}, '${body}', datetime('now'))`
  );
  res.redirect(`/claims/${req.params.id}`);
});

/**
 * JSON API used by the mobile app and partner integrations.
 */
router.get('/api/:id', (req, res) => {
  const claim = queryOne(`SELECT * FROM claims WHERE id = ${req.params.id}`);
  if (!claim) return res.status(404).json({ error: 'not found' });

  const member = queryOne(`SELECT * FROM users WHERE member_id = '${claim.member_id}'`);
  res.json({ claim, member });
});

module.exports = router;
