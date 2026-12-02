const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { OAuth2Client } = require('google-auth-library');

const User = require('../models/User');
const { config } = require('../config/env');
const { AppError } = require('../utils');
const { validate } = require('../middleware/validate');
const { signToken, requireAuth } = require('../middleware/auth');

const googleClient = new OAuth2Client();

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(8, 'at least 8 characters').max(72, 'at most 72 characters');

const publicUser = (u) => ({ id: String(u._id), name: u.name, email: u.email, profilePic: u.profilePic });
const session = (u) => ({ success: true, token: signToken(u), user: publicUser(u) });

// Used by the email-first login flow. Rate limited; note it reveals whether an email is registered.
router.post('/check-email', validate(z.object({ email })), async (req, res) => {
  const exists = await User.exists({ email: req.body.email });
  res.json({ success: true, exists: !!exists });
});

router.post(
  '/register',
  validate(z.object({ name: z.string().trim().min(1).max(80), email, password })),
  async (req, res) => {
    const { name, email, password } = req.body;
    if (await User.exists({ email })) throw new AppError(409, 'An account with this email already exists');
    const hash = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email, password: hash });
    res.status(201).json(session(user));
  }
);

router.post('/login', validate(z.object({ email, password: z.string().min(1).max(72) })), async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password');
  // Same message for every failure so the endpoint does not leak which part was wrong.
  const invalid = new AppError(401, 'Invalid email or password');
  if (!user) throw invalid;
  if (!user.password) throw new AppError(400, user.googleId ? 'This account uses Google sign-in. Please log in with Google.' : 'Invalid login state');
  if (!(await bcrypt.compare(password, user.password))) throw invalid;
  res.json(session(user));
});

// The client sends the Google ID token ("credential"); we verify its signature and audience server-side.
router.post('/google-login', validate(z.object({ credential: z.string().min(20) })), async (req, res) => {
  if (!config.googleClientId) throw new AppError(503, 'Google sign-in is not configured on the server.');
  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: req.body.credential, audience: config.googleClientId });
    payload = ticket.getPayload();
  } catch {
    throw new AppError(401, 'Google sign-in could not be verified');
  }
  if (!payload?.email || !payload.email_verified) throw new AppError(401, 'Google account email is not verified');

  const emailAddr = payload.email.toLowerCase();
  let user = await User.findOne({ email: emailAddr });
  if (!user) {
    user = await User.create({ name: payload.name, email: emailAddr, googleId: payload.sub, profilePic: payload.picture });
  } else if (!user.googleId) {
    user.googleId = payload.sub;
    if (!user.profilePic && payload.picture) user.profilePic = payload.picture;
    await user.save();
  }
  res.json(session(user));
});

router.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) throw new AppError(401, 'Account no longer exists');
  res.json({ success: true, user: publicUser(user) });
});

router.patch('/me', requireAuth, validate(z.object({ name: z.string().trim().min(1).max(80) })), async (req, res) => {
  const user = await User.findByIdAndUpdate(req.user.id, { name: req.body.name }, { new: true });
  if (!user) throw new AppError(401, 'Account no longer exists');
  res.json({ success: true, user: publicUser(user) });
});

module.exports = router;
