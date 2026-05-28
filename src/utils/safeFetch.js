const dns = require('dns').promises;
const net = require('net');
const fetch = require('node-fetch');

/**
 * SSRF-safe fetch wrapper.
 *
 * - Only http/https URLs are allowed.
 * - The host is DNS-resolved first; every returned address is checked against
 *   a deny-list of loopback, link-local, private (RFC 1918), CGNAT, multicast,
 *   and IPv6 ULA / link-local / IPv4-mapped ranges. Any deny-listed address
 *   aborts the request before we open a socket.
 * - Redirects are not followed automatically (`redirect: 'manual'`).
 * - The response body is hard-capped at 1 MiB.
 * - A 10 s overall timeout is enforced via AbortController.
 */
const MAX_BODY_BYTES = 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 10_000;

function ipv4ToInt(addr) {
  return addr
    .split('.')
    .reduce((acc, oct) => (acc << 8) + Number(oct), 0) >>> 0;
}

function inV4Range(addr, cidr) {
  const [base, bits] = cidr.split('/');
  const mask = bits === '0' ? 0 : (~0 << (32 - Number(bits))) >>> 0;
  return (ipv4ToInt(addr) & mask) === (ipv4ToInt(base) & mask);
}

function isPrivateIPv4(addr) {
  return (
    inV4Range(addr, '10.0.0.0/8') ||
    inV4Range(addr, '127.0.0.0/8') ||
    inV4Range(addr, '169.254.0.0/16') ||
    inV4Range(addr, '172.16.0.0/12') ||
    inV4Range(addr, '192.168.0.0/16') ||
    inV4Range(addr, '100.64.0.0/10') || // CGNAT
    inV4Range(addr, '224.0.0.0/4') || // multicast
    inV4Range(addr, '0.0.0.0/8') ||
    inV4Range(addr, '240.0.0.0/4') // reserved / broadcast
  );
}

function isPrivateIPv6(addr) {
  const lower = addr.toLowerCase();
  if (lower === '::1' || lower === '::') return true;
  // IPv4-mapped (::ffff:a.b.c.d) — check the embedded v4
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIPv4(mapped[1]);
  // fc00::/7 — Unique Local Addresses
  if (/^f[cd]/.test(lower)) return true;
  // fe80::/10 — link-local
  if (/^fe[89ab]/.test(lower)) return true;
  // ff00::/8 — multicast
  if (/^ff/.test(lower)) return true;
  return false;
}

function isBlockedAddress(addr) {
  const family = net.isIP(addr);
  if (family === 4) return isPrivateIPv4(addr);
  if (family === 6) return isPrivateIPv6(addr);
  return true; // not an IP literal
}

async function assertHostAllowed(hostname) {
  if (net.isIP(hostname)) {
    if (isBlockedAddress(hostname)) {
      throw new Error('blocked host (private/loopback/reserved address)');
    }
    return;
  }
  const records = await dns.lookup(hostname, { all: true });
  if (!records.length) throw new Error('host did not resolve');
  for (const r of records) {
    if (isBlockedAddress(r.address)) {
      throw new Error('blocked host (resolves to private address)');
    }
  }
}

async function safeFetch(rawUrl, options = {}) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch (e) {
    throw new Error('invalid URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`disallowed protocol: ${url.protocol}`);
  }
  await assertHostAllowed(url.hostname);

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs || DEFAULT_TIMEOUT_MS
  );

  try {
    const response = await fetch(url.toString(), {
      method: options.method || 'GET',
      headers: options.headers,
      body: options.body,
      redirect: 'manual',
      signal: controller.signal,
    });

    // Cap the response body at MAX_BODY_BYTES.
    const chunks = [];
    let received = 0;
    for await (const chunk of response.body) {
      received += chunk.length;
      if (received > MAX_BODY_BYTES) {
        controller.abort();
        throw new Error('response body exceeded 1 MiB cap');
      }
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks).toString('utf8');
    return { status: response.status, headers: response.headers, body };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { safeFetch };
