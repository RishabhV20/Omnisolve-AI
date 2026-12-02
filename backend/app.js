const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const { config } = require('./config/env');
const { globalLimiter, authLimiter } = require('./middleware/rateLimit');
const apiRoutes = require('./routes/api');
const authRoutes = require('./routes/auth');

function createApp() {
  const app = express();
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, cb) {
        // allow same-origin / curl (no Origin header) and the configured frontends
        if (!origin || config.clientOrigins.includes(origin)) return cb(null, true);
        cb(null, false);
      },
    })
  );
  app.use(globalLimiter);
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.get('/', (_req, res) => res.send('OmniSolve API is running.'));

  app.use('/auth', authLimiter, authRoutes);
  app.use('/api', apiRoutes);

  app.use((_req, res) => res.status(404).json({ success: false, error: 'Not found' }));

  // Central error handler (Express 5 forwards rejected async handlers here automatically).
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (res.headersSent) return res.end();
    let status = err.status || err.statusCode || 500;
    let message = err.expose ? err.message : 'Internal server error';
    if (err.name === 'MulterError') {
      status = 400;
      message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 5 MB)' : err.message;
    } else if (err.type === 'entity.parse.failed') {
      status = 400;
      message = 'Invalid JSON body';
    } else if (err.code === 11000) {
      status = 409;
      message = 'Already exists';
    }
    if (status >= 500) console.error(err);
    res.status(status).json({ success: false, error: message });
  });

  return app;
}

module.exports = { createApp };
