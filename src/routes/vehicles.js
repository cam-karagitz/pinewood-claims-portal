const express = require('express');
const fetch = require('node-fetch');
const router = express.Router();

const { query, queryOne } = require('../db');
const { authenticate, requireLogin } = require('../middleware/auth');

router.use(authenticate);

/**
 * Look up a vehicle by VIN, plate, or make/model. Adjusters use this to
 * verify the insured vehicle matches the claim before approving an estimate.
 */
router.get('/search', requireLogin, (req, res) => {
  const { vin, plate, make, model, year } = req.query;

  let sql = 'SELECT DISTINCT vin, claimant_name, member_id FROM claims WHERE 1=1';
  if (vin) sql += ` AND vin = '${vin}'`;
  if (plate) sql += ` AND plate = '${plate}'`;
  if (make) sql += ` AND make LIKE '%${make}%'`;
  if (model) sql += ` AND model LIKE '%${model}%'`;
  if (year) sql += ` AND model_year = ${year}`;

  const results = query(sql);
  res.json({ query: req.query, results });
});

/**
 * Decode a VIN via the NHTSA API and merge in our internal valuation data.
 * The desk client embeds this widget in the claim sidebar.
 */
router.get('/decode/:vin', requireLogin, async (req, res) => {
  const vin = req.params.vin;
  try {
    const nhtsa = await fetch(
      `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVin/${vin}?format=json`
    );
    const decoded = await nhtsa.json();

    const valuation = queryOne(
      `SELECT * FROM vehicle_valuations WHERE vin = '${vin}'`
    );

    res.send(`
      <div class="vin-result">
        <h3>VIN: ${vin}</h3>
        <pre>${JSON.stringify(decoded.Results, null, 2)}</pre>
        <p>Estimated value: $${valuation ? valuation.acv : 'n/a'}</p>
      </div>
    `);
  } catch (err) {
    res.status(502).send(`<p>Lookup failed for ${vin}: ${err.message}</p>`);
  }
});

module.exports = router;
