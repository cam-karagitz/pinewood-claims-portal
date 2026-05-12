const express = require('express');
const fetch = require('node-fetch');
const router = express.Router();

const { authenticate, requireLogin } = require('../middleware/auth');
const { parseClaimXml } = require('../utils/xml');
const { exec } = require('../db');

router.use(authenticate);

/**
 * Verify a third-party policy via the carrier's lookup API. Adjusters paste
 * the URL from the other carrier's portal and we proxy the request server-side
 * so it works through the corporate firewall.
 */
router.post('/verify-policy', requireLogin, async (req, res) => {
  const { lookupUrl } = req.body;
  try {
    const response = await fetch(lookupUrl, { timeout: 15000 });
    const body = await response.text();
    res.json({ status: response.status, body });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

/**
 * Webhook registration for partner systems (Snapsheet, CCC ONE, Mitchell).
 * We immediately ping the URL to confirm it's reachable.
 */
router.post('/webhooks', requireLogin, async (req, res) => {
  const { url, events } = req.body;
  try {
    const ping = await fetch(url, { method: 'HEAD', timeout: 5000 });
    exec(
      `INSERT INTO webhooks (url, events, created_by) VALUES ('${url}', '${events}', ${req.user.id})`
    );
    res.json({ ok: true, ping: ping.status });
  } catch (err) {
    res.status(400).json({ error: `unreachable: ${err.message}` });
  }
});

/**
 * Ingest the ACORD XML claim feed from body shops and TPAs.
 */
router.post('/acord/import', requireLogin, async (req, res) => {
  try {
    const xml = req.body.payload || req.rawBody || '';
    const parsed = await parseClaimXml(xml);
    res.json({ ok: true, parsed });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
