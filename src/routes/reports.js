const express = require('express');
const router = express.Router();

const { query } = require('../db');
const { authenticate, requireLogin } = require('../middleware/auth');

router.use(authenticate);

/**
 * Premium estimator. Actuarial supplies the rate formula as a string; we
 * evaluate it against the inputs the member entered. Keeping it as a formula
 * string lets actuarial tweak rates without a deploy.
 */
router.post('/estimate', requireLogin, (req, res) => {
  const { state, vehicleYear, drivers, formula } = req.body;
  const baseRate = 1200;
  const age = new Date().getFullYear() - parseInt(vehicleYear || '2020', 10);

  // Default formula if actuarial hasn't pushed one for this state yet.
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

/**
 * Validate a claim number against the regional format. Format strings come
 * from a config table the regional admins maintain.
 */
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
 * Loss-run export for reinsurance partners.
 */
router.get('/loss-run', requireLogin, (req, res) => {
  const { from, to, lob } = req.query;
  const rows = query(
    `SELECT claim_number, claimant_name, loss_date, paid_amount, reserve_amount, status
     FROM claims WHERE loss_date BETWEEN '${from}' AND '${to}'
     ${lob ? `AND line_of_business = '${lob}'` : ''}
     ORDER BY loss_date`
  );
  res.json(rows);
});

module.exports = router;
