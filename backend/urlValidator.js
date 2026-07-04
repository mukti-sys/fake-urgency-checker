// VERIFIED: Backend validates URL format (rejects non-http/https); resolves hostname
// and blocks private IP ranges (127.x, 10.x, 172.16.x, 192.168.x, 169.254.x, IPv6 loopback/private);
// rejects credentials in URL; caps URL length; all async paths wrapped in try/catch.
'use strict';

const { URL } = require('url');
const dnsp = require('dns').promises;
const dns = require('dns');
const http = require('http');
const https = require('https');
const net = require('net');
const ipRangeCheck = require('ip-range-check');

// Address ranges that must never be reachable through the proxy. Hitting any of
// these would let a caller probe the host's own loopback, the private LAN, or the
// cloud metadata endpoint (169.254.169.254) — the classic SSRF targets.
const BLOCKED_RANGES = [
  '127.0.0.0/8', // loopback
  '0.0.0.0/8', // "this" network / unspecified
  '10.0.0.0/8', // private
  '172.16.0.0/12', // private
  '192.168.0.0/16', // private
  '169.254.0.0/16', // link-local (AWS/GCP/Azure metadata endpoint lives here)
  '100.64.0.0/10', // carrier-grade NAT
  '::1/128', // IPv6 loopback
  '::/128', // IPv6 unspecified
  'fc00::/7', // IPv6 unique-local (private)
  'fe80::/10', // IPv6 link-local
  '::ffff:0:0/96', // IPv4-mapped IPv6 — catch-all for the hex-colon form
];

const MAX_URL_LENGTH = 2048;

// Normalize an address before range-checking it:
//   - strip an IPv6 zone id (e.g. "fe80::1%eth0" -> "fe80::1")
//   - de-map a dotted IPv4-mapped IPv6 address (e.g. "::ffff:10.0.0.1" -> "10.0.0.1")
//     so it is checked against the IPv4 ranges. Public mapped addresses like
//     "::ffff:8.8.8.8" correctly reduce to "8.8.8.8" and stay allowed.
// The hex-colon mapped form (e.g. "::ffff:0a00:0001") is not de-mapped here; the
// "::ffff:0:0/96" range in BLOCKED_RANGES is the backstop that catches it.
function normalizeIp(addr) {
  if (typeof addr !== 'string') return addr;
  let out = addr.trim().toLowerCase();
  const zone = out.indexOf('%');
  if (zone !== -1) out = out.slice(0, zone);
  const mapped = out.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  return mapped ? mapped[1] : out;
}

// True if the address (after normalization) falls in any blocked range.
function isBlockedAddress(addr) {
  return ipRangeCheck(normalizeIp(addr), BLOCKED_RANGES);
}

// Resolve BOTH A (IPv4) and AAAA (IPv6) records. dns.resolve() alone only returns
// A records, which would let an attacker smuggle an internal target behind an
// AAAA-only hostname. We gather every address the host advertises and reject if
// ANY of them lands in a blocked range.
async function resolveAllAddresses(hostname) {
  const results = await Promise.allSettled([
    dnsp.resolve4(hostname),
    dnsp.resolve6(hostname),
  ]);

  const addresses = [];
  for (const r of results) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      addresses.push(...r.value);
    }
  }
  return addresses;
}

async function validateUrl(raw) {
  // 1. Must be a non-empty string within a sane length before we even parse it.
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new Error('A URL is required.');
  }
  if (raw.length > MAX_URL_LENGTH) {
    throw new Error('URL too long.');
  }

  // 2. Must be a syntactically valid URL.
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('Invalid URL format.');
  }

  // 3. Must be http or https only (blocks file:, ftp:, gopher:, data:, etc.).
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only http and https URLs are allowed.');
  }

  // 4. No embedded credentials (user:pass@host can be used to confuse parsers).
  if (parsed.username || parsed.password) {
    throw new Error('URLs with credentials are not allowed.');
  }

  // 5. Must have a hostname.
  if (!parsed.hostname) {
    throw new Error('URL is missing a hostname.');
  }

  // 6a. If the host is already an IP literal, check it directly. DNS resolution
  // is unreliable on literals, and doing so would otherwise mislabel a literal
  // public IP as "could not resolve". Strip brackets from IPv6 literals.
  const literalHost = parsed.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(literalHost)) {
    if (isBlockedAddress(literalHost)) {
      throw new Error(
        'Requests to internal network addresses are not allowed.'
      );
    }
    return { href: parsed.href, addresses: [literalHost] };
  }

  // 6b. Otherwise resolve the hostname and confirm no resolved address is internal.
  let addresses;
  try {
    addresses = await resolveAllAddresses(parsed.hostname);
  } catch {
    throw new Error('Could not resolve hostname.');
  }

  if (addresses.length === 0) {
    throw new Error('Could not resolve hostname.');
  }

  for (const addr of addresses) {
    if (isBlockedAddress(addr)) {
      throw new Error('Requests to internal network addresses are not allowed.');
    }
  }

  return { href: parsed.href, addresses };
}

// ---------------------------------------------------------------------------
// Connection-time SSRF guard (closes the TOCTOU / DNS-rebinding gap).
//
// validateUrl() runs a PRE-FLIGHT check, but the address it resolves is not
// necessarily the one Node connects to — axios would re-resolve the hostname
// when opening the socket, so a rebinding DNS server could return a public IP
// for the check and a private IP for the fetch.
//
// safeLookup is installed as the `lookup` function on the HTTP(S) agent used
// for the actual request. Node calls it to resolve every connection (the
// initial request AND every redirect hop). We resolve ONCE, reject if any
// returned address is internal, and hand the SAME address back to the socket —
// so the IP that was checked is exactly the IP that gets connected to. There
// is no second resolution to race.
// ---------------------------------------------------------------------------
function safeLookup(hostname, options, callback) {
  // Node may call lookup(hostname, callback) or lookup(hostname, options, callback).
  if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  const family =
    options && typeof options === 'object' ? options.family : options;

  dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
    if (err) return callback(err);

    // Reject if ANY resolved address is in a blocked range. Using the OS
    // resolver (dns.lookup) here also honors /etc/hosts, catching aliases that
    // dns.resolve would miss.
    for (const a of addresses) {
      if (isBlockedAddress(a.address)) {
        return callback(
          new Error('Requests to internal network addresses are not allowed.')
        );
      }
    }

    let chosen = addresses;
    if (family === 4) chosen = addresses.filter((a) => a.family === 4);
    else if (family === 6) chosen = addresses.filter((a) => a.family === 6);
    if (chosen.length === 0) chosen = addresses;

    if (options && options.all) return callback(null, chosen);
    return callback(null, chosen[0].address, chosen[0].family);
  });
}

// Agents that pin every connection through safeLookup. keepAlive is off so a
// validated socket is never silently reused for a later request to the same host.
function createGuardedAgents() {
  return {
    httpAgent: new http.Agent({ lookup: safeLookup, keepAlive: false }),
    httpsAgent: new https.Agent({ lookup: safeLookup, keepAlive: false }),
  };
}

// Per-redirect re-check. Runs before each redirect hop is followed.
//
//   - protocol / credentials: URL-level checks safeLookup can't do.
//   - literal-IP target: CRITICAL. Node skips the agent `lookup` when the host
//     is already an IP literal (net.isIP() is truthy), so safeLookup does NOT
//     fire for a redirect to e.g. http://169.254.169.254/. We must IP-check
//     literal hosts here. Hostname targets are still covered by safeLookup at
//     connect time.
function assertSafeRedirect(options) {
  const protocol = options.protocol;
  if (protocol !== 'http:' && protocol !== 'https:') {
    throw new Error('Redirect to a non-http(s) URL was blocked.');
  }
  if (options.auth) {
    throw new Error('Redirect containing credentials was blocked.');
  }

  // follow-redirects populates hostname/host; strip brackets from IPv6 literals.
  const rawHost = options.hostname || options.host || '';
  const host = rawHost.replace(/^\[|\]$/g, '');
  if (host && net.isIP(host) && isBlockedAddress(host)) {
    throw new Error('Requests to internal network addresses are not allowed.');
  }
}

module.exports = {
  validateUrl,
  BLOCKED_RANGES,
  normalizeIp,
  isBlockedAddress,
  safeLookup,
  createGuardedAgents,
  assertSafeRedirect,
};
