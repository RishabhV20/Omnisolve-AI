const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');

// Every /api route requires a valid JWT.
router.use(requireAuth);
router.use('/docs', require('./docs'));
router.use('/', require('./chat'));

module.exports = router;
