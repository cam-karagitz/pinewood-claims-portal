const express = require('express');
const router = express.Router();

const { authenticate, requireLogin } = require('../middleware/auth');
const { parseClaimXml } = require('../utils/xml');
const { safeFetch } = require('../utils/safeFetch');
const { exec } = require('../db');

router.use(authenticate);

const ALLOWED_EVENTS = new Set([
  'claim.created',
  'claim.updated',
  'claim.closed',
  'payment.issued',
]);

/**
 * Verify a third-party policy via the carrier's lookup API. Adjusters paste
 * the URL from the other carrier's portal and we proxy the request server-side
 * so it works through the corporate firewall.
 *
 * Requests are routed through safeFetch which refuses private / loopback /
 * link-local / CGNAT / multicast destinations and caps the response at 1 MiB.
 */
router.post('/verify-policy', requireLogin, async (req, res) => {
  const { lookupUrl } = req.body || {};
  if (typeof lookupUrl !== 'string' || !lookupUrl) {
    return res.status(400).json({ error: 'lookupUrl required' });
  }
  try {
    const response = await safeFetch(lookupUrl, { timeoutMs: 15000 });
    res.json({ status: response.status, body: response.body });
  } catch (err) {
    console.error('[integrations] verify-policy failed', err);
    res.status(502).json({ error: 'lookup failed' });
  }
});

/**
 * Webhook registration for partner systems (Snapsheet, CCC ONE, Mitchell).
 * The URL is validated through safeFetch on the confirmation ping; the
 * persisted record carries only what we validated.
 */
router.post('/webhooks', requireLogin, async (req, res) => {
  const url = typeof req.body?.url === 'string' ? req.body.url : '';
  const events = req.body?.events;
  if (!url) return res.status(400).json({ error: 'url required' });
  if (!Array.isArray(events) || !events.length) {
    return res.status(400).json({ error: 'events must be a non-empty array' });
  }
  for (const evt of events) {
    if (typeof evt !== 'string' || !ALLOWED_EVENTS.has(evt)) {
      return res.status(400).json({ error: 'invalid event in list' });
    }
  }

  try {
    const ping = await safeFetch(url, { method: 'HEAD', timeoutMs: 5000 });
    exec(
      `INSERT INTO webhooks (url, events, created_by) VALUES (?, ?, ?)`,
      [url, events.join(','), req.user.id]
    );
    res.json({ ok: true, ping: ping.status });
  } catch (err) {
    console.error('[integrations] webhook registration failed', err);
    res.status(400).json({ error: 'webhook URL is not reachable' });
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
    console.error('[integrations] acord import failed', err);
    res.status(400).json({ error: 'failed to parse claim payload' });
  }
});

module.exports = router;
