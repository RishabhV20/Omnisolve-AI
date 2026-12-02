const { config, assertConfig } = require('./config/env');
const connectDB = require('./config/db');
const { createApp } = require('./app');

(async () => {
  try {
    assertConfig();
    await connectDB();
    const app = createApp();
    const server = app.listen(config.port, () => console.log(`OmniSolve API listening on :${config.port}`));
    const shutdown = () => server.close(() => process.exit(0));
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  } catch (err) {
    console.error('Startup failed:', err.message);
    process.exit(1);
  }
})();
