const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const base = { standardHeaders: 'draft-7', legacyHeaders: false };
const json = (message) => ({ message: { success: false, error: message } });

const globalLimiter = rateLimit({ ...base, windowMs: 15 * 60 * 1000, limit: 600, ...json('Too many requests, slow down.') });

const authLimiter = rateLimit({ ...base, windowMs: 15 * 60 * 1000, limit: 30, ...json('Too many auth attempts. Try again in a few minutes.') });

// Per-user limit for the expensive Gemini endpoints (runs after requireAuth).
const solveLimiter = rateLimit({
  ...base,
  windowMs: 60 * 1000,
  limit: 12,
  keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip),
  ...json('You are sending requests too quickly. Please wait a minute.'),
});

const uploadLimiter = rateLimit({
  ...base,
  windowMs: 60 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip),
  ...json('Upload limit reached. Try again later.'),
});

module.exports = { globalLimiter, authLimiter, solveLimiter, uploadLimiter };
