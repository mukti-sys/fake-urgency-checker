// VERIFIED: Rate limiter — 10 requests per IP per 1-minute window; returns 429 with
// Retry-After header (standardHeaders) and a human-readable JSON message.
'use strict';

const rateLimit = require('express-rate-limit');

const limiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10, // 10 requests per IP per window
  standardHeaders: true, // sends RateLimit-* and Retry-After headers
  legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a minute.' },
});

module.exports = limiter;
