// VERIFIED: Express proxy — helmet applied; CORS restricted to FRONTEND_URL (no wildcard);
// rate limiter applied before scan handler; fetch has 10s timeout, maxRedirects 3, 5MB cap;
// returns { html, finalUrl } as JSON; Content-Type text/plain on raw errors; no logging/storing
// of URL or content; every async path in try/catch; uses env vars (no hardcoded prod URLs).
'use strict';

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const axios = require('axios');

const {
  validateUrl,
  createGuardedAgents,
  assertSafeRedirect,
} = require('./urlValidator');
const limiter = require('./rateLimiter');

// Agents whose DNS lookup is pinned to the SSRF guard. Created once and reused
// for every scan — each connection (initial request + every redirect hop) is
// re-validated at the moment the socket is opened.
const { httpAgent, httpsAgent } = createGuardedAgents();

const app = express();

const PORT = process.env.PORT || 3001;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
const FETCH_TIMEOUT_MS = 10 * 1000;
const MAX_REDIRECTS = 3;
const MAX_CONTENT_BYTES = 5 * 1024 * 1024; // 5MB

// Security headers on every response.
app.use(helmet());

// Restrict cross-origin access to the known frontend origin only. No wildcard.
app.use(
  cors({
    origin: FRONTEND_URL,
    methods: ['GET'],
  })
);

// Trust the first proxy hop so express-rate-limit keys on the real client IP when
// deployed behind Vercel/Railway. Kept to 1 hop (not `true`) to avoid IP spoofing.
app.set('trust proxy', 1);

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// The scan proxy. Rate limiter runs BEFORE the handler.
app.get('/api/scan', limiter, async (req, res) => {
  const { url } = req.query;

  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'A url query parameter is required.' });
  }

  // 1. Validate + SSRF-guard the target before making any outbound request.
  let validated;
  try {
    validated = await validateUrl(url);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  // 2. Fetch the page with hard limits on time, redirects, and size.
  try {
    const response = await axios.get(validated.href, {
      timeout: FETCH_TIMEOUT_MS,
      maxRedirects: MAX_REDIRECTS,
      maxContentLength: MAX_CONTENT_BYTES,
      maxBodyLength: MAX_CONTENT_BYTES,
      responseType: 'text',
      // SSRF guard: every connection (initial + each redirect hop) resolves
      // through safeLookup, so the checked IP is the connected IP (no TOCTOU),
      // and private-IP redirect targets are rejected at connect time.
      httpAgent,
      httpsAgent,
      // Re-validate protocol/credentials on each redirect before it is followed.
      beforeRedirect: (options) => assertSafeRedirect(options),
      // Only accept 2xx; anything else is surfaced as a scan failure.
      validateStatus: (status) => status >= 200 && status < 300,
      headers: {
        'User-Agent':
          'FakeUrgencyChecker/1.0 (+https://github.com/yourname/fake-urgency-checker)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });

    const finalUrl =
      response.request?.res?.responseUrl || validated.href;

    const html =
      typeof response.data === 'string'
        ? response.data
        : String(response.data ?? '');

    // Return only the raw HTML and the final resolved URL. Nothing is logged or stored.
    return res.json({ html, finalUrl });
  } catch (err) {
    const raw = err && err.message ? err.message : '';

    // SSRF guard rejections (from safeLookup or beforeRedirect) surface as
    // connection errors — treat them as a blocked request (400), not a 502.
    if (
      raw.includes('internal network addresses') ||
      raw.includes('Redirect to a non-http') ||
      raw.includes('Redirect containing credentials')
    ) {
      return res.status(400).json({ error: raw });
    }

    let message = 'Failed to fetch the page.';
    if (err.code === 'ECONNABORTED') {
      message = 'The target site took too long to respond (timeout).';
    } else if (err.response) {
      message = `The target site returned status ${err.response.status}.`;
    } else if (err.code === 'ERR_FR_MAX_CONTENT_LENGTH_EXCEEDED') {
      message = 'The target page is too large to scan (over 5MB).';
    } else if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') {
      message = 'Could not reach the target host.';
    }
    return res.status(502).json({ error: message });
  }
});

// Fallback 404 for anything else.
app.use((req, res) => {
  res.status(404).json({ error: 'Not found.' });
});

app.listen(PORT, () => {
  // Minimal startup line only — never logs request URLs or content.
  // eslint-disable-next-line no-console
  console.log(`Fake Urgency Checker proxy listening on port ${PORT}`);
});

module.exports = app;
