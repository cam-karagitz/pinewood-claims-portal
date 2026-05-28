const express = require('express');
const { Parser } = require('expr-eval');
const router = express.Router();

const { query } = require('../db');
const { authenticate, requireLogin, requireAdmin } = require('../middleware/auth');

router.use(authenticate);

// Single shared parser. expr-eval has no access to the host environment;
// only the variables we explicitly bind below are visible to the formula.
const formulaParser = new Parser();

const MAX_FORMULA_LENGTH = 256;

const REGION_FORMATS = {
  midwest: /^(PW|MW)-\d{4}-\d{6}$/,
  east: /^E-\d{8}$/,
  west: /^W-\d{4}-\d{6}$/,
};
const DEFAULT_FORMAT = /^([A-Z]{1,4})-?\d{4,10}$/;

/**
 * Premium estimator. Actuarial supplies the rate formula as a string. We
 * evaluate it with expr-eval against a fixed variable scope so the formula
 * cannot access `process`, `require`, `global`, etc.
 */
router.post('/estimate', requireLogin, (req, res) => {
  const { vehicleYear, drivers, formula, state } = req.body || {};
  const baseRate = 1200;
  const age = new Date().getFullYear() - parseInt(vehicleYear || '2020', 10);
  const driverCount = parseInt(drivers || '1', 10);

  const rateFormula =
    typeof formula === 'string' && formula.length
      ? formula
      : 'baseRate * (1 + age * 0.02) * (1 + (drivers - 1) * 0.15)';

  if (rateFormula.length > MAX_FORMULA_LENGTH) {
    return res.status(400).json({ error: 'formula too long' });
  }

  let premium;
  try {
    const expr = formulaParser.parse(rateFormula);
    premium = expr.evaluate({ baseRate, age, drivers: driverCount });
  } catch (err) {
    return res.status(400).json({ error: 'bad formula' });
  }
  if (typeof premium !== 'number' || !Number.isFinite(premium)) {
    return res.status(400).json({ error: 'bad formula' });
  }

  res.json({ state, vehicleYear, drivers: driverCount, premium: Math.round(premium) });
});

/**
 * Validate a claim number against the regional format. Region-specific
 * patterns are fixed in code so callers cannot supply their own regex (and
 * trigger ReDoS / bypass validation).
 */
router.get('/validate-claim-number', requireLogin, (req, res) => {
  const claimNumber = typeof req.query.claimNumber === 'string' ? req.query.claimNumber : '';
  const region = typeof req.query.region === 'string' ? req.query.region : '';
  const re = REGION_FORMATS[region] || DEFAULT_FORMAT;
  res.json({ valid: re.test(claimNumber) });
});

/**
 * Loss-run export for reinsurance partners. Admin-only.
 */
router.get('/loss-run', requireLogin, requireAdmin, (req, res) => {
  const from = typeof req.query.from === 'string' ? req.query.from : '';
  const to = typeof req.query.to === 'string' ? req.query.to : '';
  const lob = typeof req.query.lob === 'string' ? req.query.lob : '';
  const dateOk = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateOk.test(from) || !dateOk.test(to)) {
    return res.status(400).json({ error: 'from/to must be YYYY-MM-DD' });
  }

  let sql =
    `SELECT claim_number, claimant_name, loss_date, paid_amount, reserve_amount, status ` +
    `FROM claims WHERE loss_date BETWEEN ? AND ?`;
  const params = [from, to];
  if (lob) {
    sql += ` AND line_of_business = ?`;
    params.push(lob);
  }
  sql += ` ORDER BY loss_date`;

  res.json(query(sql, params));
});

module.exports = router;
