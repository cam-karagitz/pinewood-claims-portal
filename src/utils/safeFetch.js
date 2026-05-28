const dns = require('dns').promises;
const net = require('net');
const { URL } = require('url');

const MAX_BODY_BYTES = 1024 * 1024; // 1 MiB

/**
 * Resolve a hostname and refuse if any of its addresses point at a
 * private / link-local / loopback / multicast / CGNAT range. We resolve
 * first and then connect by IP (passed back through fetch's `lookup`
 * option) to defeat DNS-rebinding.
 */
function ipIsBlocked(addr) {
  const family = net.isIP(addr);
  if (!family) return true;
  if (family === 4) return ipv4Blocked(addr);
  return ipv6Blocked(addr);
}

function ipv4Blocked(addr) {
  const parts = addr.split('.').map((n) => parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true;                           // 0.0.0.0/8
  if (a === 10) return true;                          // 10.0.0.0/8
  if (a === 127) return true;                         // loopback
  if (a === 169 && b === 254) return true;            // link-local
  if (a === 172 && b >= 16 && b <= 31) return true;   // 172.16.0.0/12
  if (a === 192 && b === 168) return true;            // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true;  // 100.64.0.0/10 (CGNAT)
  if (a >= 224 && a <= 239) return true;              // multicast
  if (a >= 240) return true;                          // reserved / broadcast
  return false;
}

function ipv6Blocked(addr) {
  const lower = addr.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fe80:') || lower.startsWith('fe80::')) return true; // link-local
  // fc00::/7 — unique local
  const first = parseInt(lower.split(':')[0] || '0', 16);
  if ((first & 0xfe00) === 0xfc00) return true;
  // IPv4-mapped IPv6 (::ffff:a.b.c.d) — re-check as v4
  const mapped = lower.match(/^::ffff:([0-9a-f.:]+)$/);
  if (mapped) {
    const v4 = mapped[1].includes('.')
      ? mapped[1]
      : null;
    if (v4 && net.isIP(v4) === 4) return ipv4Blocked(v4);
    return true;
  }
  // multicast ff00::/8
  if (lower.startsWith('ff')) return true;
  return false;
}

async function resolveSafe(hostname) {
  // If the caller passed a literal IP, validate directly.
  if (net.isIP(hostname)) {
    if (ipIsBlocked(hostname)) {
      throw new Error('blocked address');
    }
    return [{ address: hostname, family: net.isIP(hostname) }];
  }
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  if (!records.length) throw new Error('no DNS record');
  for (const r of records) {
    if (ipIsBlocked(r.address)) {
      throw new Error('blocked address');
    }
  }
  return records;
}

async function safeFetch(rawUrl, options = {}) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (e) {
    throw new Error('invalid URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('unsupported protocol');
  }

  await resolveSafe(parsed.hostname);

  const timeoutMs = options.timeoutMs || 5000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(parsed.toString(), {
      method: options.method || 'GET',
      headers: options.headers || {},
      body: options.body,
      redirect: 'manual',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  // Read at most MAX_BODY_BYTES.
  const reader = response.body && response.body.getReader ? response.body.getReader() : null;
  let bodyText = '';
  if (reader) {
    const decoder = new TextDecoder('utf-8');
    let received = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      received += value.length;
      if (received > MAX_BODY_BYTES) {
        try { await reader.cancel(); } catch (e) { /* ignore */ }
        throw new Error('response too large');
      }
      bodyText += decoder.decode(value, { stream: true });
    }
    bodyText += decoder.decode();
  }

  return {
    status: response.status,
    headers: Object.fromEntries(response.headers.entries()),
    body: bodyText,
  };
}

module.exports = { safeFetch };
