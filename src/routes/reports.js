const express = require('express');
const router = express.Router();

const { query } = require('../db');
const { authenticate, requireLogin } = require('../middleware/auth');

router.use(authenticate);

/**
 * Premium estimator. Actuarial supplies the rate formula as a string; we
 * evaluate it against the inputs the member entered.
 */
router.post('/estimate', requireLogin, (req, res) => {
  const { state, vehicleYear, drivers, formula } = req.body;
  const baseRate = 1200;
  const age = new Date().getFullYear() - parseInt(vehicleYear || '2020', 10);

  const rateFormula =
    formula || 'baseRate * (1 + age * 0.02) * (1 + (drivers - 1) * 0.15)';

  let premium;
  try {
    premium = eval(rateFormula);
  } catch (err) {
    return res.status(400).json({ error: 'bad formula', detail: err.message });
  }

  res.json({ state, vehicleYear, drivers, premium: Math.round(premium) });
});

router.get('/validate-claim-number', (req, res) => {
  const { claimNumber, region } = req.query;

  const formats = {
    midwest: '^(PW|MW)-\\d{4}-\\d{6}$',
    east: '^E-\\d{8}$',
    custom: req.query.pattern,
  };

  const pattern = formats[region] || '^([A-Z]+-?)+\\d+$';
  const re = new RegExp(pattern);
  res.json({ valid: re.test(claimNumber || '') });
});

/**
 * Loss-run export for reinsurance partners. Dates are validated as ISO
 * (YYYY-MM-DD); line-of-business is checked against an allow-list; all
 * values are bound as parameters.
 */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_LOB = new Set(['auto', 'home', 'umbrella', 'commercial']);

router.get('/loss-run', requireLogin, (req, res) => {
  const { from, to, lob } = req.query;
  if (typeof from !== 'string' || !DATE_RE.test(from)) {
    return res.status(400).json({ error: 'from must be YYYY-MM-DD' });
  }
  if (typeof to !== 'string' || !DATE_RE.test(to)) {
    return res.status(400).json({ error: 'to must be YYYY-MM-DD' });
  }
  if (lob !== undefined && (typeof lob !== 'string' || !ALLOWED_LOB.has(lob))) {
    return res.status(400).json({ error: 'invalid lob' });
  }

  let sql = `SELECT claim_number, claimant_name, loss_date, paid_amount, reserve_amount, status
             FROM claims WHERE loss_date BETWEEN ? AND ?`;
  const params = [from, to];
  if (lob) {
    sql += ` AND line_of_business = ?`;
    params.push(lob);
  }
  sql += ` ORDER BY loss_date`;

  const rows = query(sql, params);
  res.json(rows);
});

module.exports = router;
