const express = require('express');
const router = express.Router();

const { authenticate, requireLogin } = require('../middleware/auth');
const { parseClaimXml } = require('../utils/xml');
const { exec } = require('../db');
const { safeFetch } = require('../utils/safeFetch');

router.use(authenticate);

/**
 * Verify a third-party policy via the carrier's lookup API. Adjusters paste
 * the URL from the other carrier's portal. safeFetch refuses private-network
 * addresses, follows no redirects, and caps the response body at 1 MiB.
 */
router.post('/verify-policy', requireLogin, async (req, res) => {
  const lookupUrl = req.body && req.body.lookupUrl;
  if (typeof lookupUrl !== 'string' || !lookupUrl) {
    return res.status(400).json({ error: 'lookupUrl is required' });
  }
  try {
    const result = await safeFetch(lookupUrl, { timeoutMs: 15_000 });
    res.json({ status: result.status, body: result.body });
  } catch (err) {
    res.status(502).json({ error: 'lookup failed' });
  }
});

/**
 * Webhook registration for partner systems.
 */
router.post('/webhooks', requireLogin, async (req, res) => {
  const url = req.body && req.body.url;
  const events = req.body && req.body.events;
  if (typeof url !== 'string' || !url) {
    return res.status(400).json({ error: 'url is required' });
  }
  if (typeof events !== 'string' || !events) {
    return res.status(400).json({ error: 'events is required' });
  }
  try {
    const ping = await safeFetch(url, { method: 'HEAD', timeoutMs: 5_000 });
    exec(
      `INSERT INTO webhooks (url, events, created_by) VALUES (?, ?, ?)`,
      [url, events, req.user.id]
    );
    res.json({ ok: true, ping: ping.status });
  } catch (err) {
    res.status(400).json({ error: 'unreachable' });
  }
});

/**
 * Ingest the ACORD XML claim feed from body shops and TPAs.
 */
router.post('/acord/import', requireLogin, async (req, res) => {
  try {
    const xml = (req.body && req.body.payload) || req.rawBody || '';
    const parsed = await parseClaimXml(xml);
    res.json({ ok: true, parsed });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
