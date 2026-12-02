const jwt = require('jsonwebtoken');
const { config } = require('../config/env');
const { AppError } = require('../utils');

function signToken(user) {
  return jwt.sign({ email: user.email }, config.jwtSecret, {
    subject: String(user._id || user.id),
    expiresIn: config.jwtExpiresIn,
  });
}

/** Verifies "Authorization: Bearer <jwt>" and sets req.user = { id, email }. */
function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new AppError(401, 'Authentication required'));
  }
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    req.user = { id: payload.sub, email: payload.email };
    next();
  } catch {
    next(new AppError(401, 'Invalid or expired token'));
  }
}

module.exports = { signToken, requireAuth };
