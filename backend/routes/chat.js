const router = require('express').Router();
const multer = require('multer');
const mongoose = require('mongoose');
const { z } = require('zod');

const Query = require('../models/Query');
const Chunk = require('../models/Chunk');
const { AppError } = require('../utils');
const { validate } = require('../middleware/validate');
const { solveLimiter } = require('../middleware/rateLimit');
const ai = require('../services/aiService');
const rag = require('../services/ragService');
const { getCache, cacheKey } = require('../services/cache');
const { config } = require('../config/env');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) =>
    /^image\/(png|jpe?g|webp|gif)$/.test(file.mimetype) ? cb(null, true) : cb(new AppError(400, 'Only PNG, JPEG, WebP or GIF images are allowed')),
});

const solveBody = z.object({
  question: z.string().max(4000).optional().default(''),
  selectedDomain: z.string().max(40).optional(),
  chatId: z.string().optional(),
});

const oid = (v) => v && v !== 'null' && v !== 'undefined' && mongoose.isValidObjectId(v);

const legacyMessages = (chat) => {
  if (chat.messages?.length || !chat.question) return [];
  let answer = {};
  try { answer = chat.answer ? JSON.parse(chat.answer) : {}; } catch { /* ignore */ }
  return [{ role: 'user', content: chat.question }, { role: 'ai', content: answer }];
};

/** Shared by /solve and /solve/stream: ownership check, history, retrieval, cache lookup. */
async function prepare(req) {
  const { question, selectedDomain, chatId } = req.body;
  const photo = req.file;
  if (!question.trim() && !photo) throw new AppError(400, 'Please enter a question or attach an image');

  let chat = null;
  let history = [];
  let legacy = [];
  if (chatId) {
    if (!oid(chatId)) throw new AppError(400, 'Invalid chat id');
    // Ownership is enforced in the query itself: someone else's chat simply is not found.
    chat = await Query.findOne({ _id: chatId, userEmail: req.user.email });
    if (!chat) throw new AppError(404, 'Chat not found');
    legacy = legacyMessages(chat);
    history = [...legacy, ...chat.messages].map((m) => ({ role: m.role, content: m.content }));
  }

  const domain = ai.detectDomain(question, selectedDomain);

  let sources = [];
  if (question.trim() && config.geminiKey && (await Chunk.exists({ userId: req.user.id }))) {
    try {
      sources = await rag.retrieve({ userId: new mongoose.Types.ObjectId(req.user.id), query: question });
    } catch (e) {
      console.error('Retrieval failed, continuing without context:', e.message);
    }
  }

  // Only context-free, history-free, image-free questions are safe to share through the cache.
  const cacheable = !history.length && !photo && !sources.length && question.trim().length > 0;
  const key = cacheable ? cacheKey(['v1', config.chatModel, domain, question.trim().toLowerCase()]) : null;

  return {
    chatId: chat ? chat._id : new mongoose.Types.ObjectId(),
    isNew: !chat,
    legacy,
    history,
    domain,
    sources,
    photo,
    question,
    key,
  };
}

const publicSources = (sources) => sources.map((s) => ({ docName: s.docName, score: Number(s.score.toFixed(2)), snippet: s.text.slice(0, 160) }));

async function persist(req, ctx, aiContent) {
  const userMsg = { role: 'user', content: ctx.question, ...(ctx.photo ? { photoName: ctx.photo.originalname } : {}) };
  const title = ctx.question.trim().slice(0, 60) || 'Image analysis';
  await Query.findOneAndUpdate(
    { _id: ctx.chatId, userEmail: req.user.email },
    {
      $push: { messages: { $each: [...ctx.legacy, userMsg, { role: 'ai', content: aiContent }] } },
      $setOnInsert: { title },
    },
    { upsert: true }
  );
}

function titleOf(c) {
  return c.title || c.question || 'Untitled chat';
}

// ---------- Solve (single JSON response) ----------
router.post('/solve', solveLimiter, upload.single('photo'), validate(solveBody), async (req, res) => {
  const ctx = await prepare(req);
  const cache = getCache();
  let summary = ctx.key ? await cache.get(ctx.key) : null;
  const cached = !!summary;
  if (!summary) {
    summary = await ai.generateAnswer({ problem: ctx.question, domain: ctx.domain, history: ctx.history, photo: ctx.photo, context: ctx.sources });
    if (ctx.key) await cache.set(ctx.key, summary);
  }
  const result = {
    domain: ctx.domain.charAt(0).toUpperCase() + ctx.domain.slice(1),
    summary,
    confidence: ai.computeConfidence(ctx.sources),
    sources: publicSources(ctx.sources),
  };
  await persist(req, ctx, result);
  res.json({ success: true, data: result, chatId: ctx.chatId, cached });
});

// ---------- Solve (Server-Sent Events stream) ----------
router.post('/solve/stream', solveLimiter, upload.single('photo'), validate(solveBody), async (req, res) => {
  const ctx = await prepare(req);

  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  const abort = new AbortController();
  res.on('close', () => { if (!res.writableEnded) abort.abort(); });

  const domainLabel = ctx.domain.charAt(0).toUpperCase() + ctx.domain.slice(1);
  send('meta', { chatId: ctx.chatId, domain: domainLabel, sources: publicSources(ctx.sources) });

  try {
    const cache = getCache();
    let full = ctx.key ? await cache.get(ctx.key) : null;
    const cached = !!full;
    if (full) {
      send('token', { text: full });
    } else {
      full = '';
      for await (const text of ai.streamAnswer({ problem: ctx.question, domain: ctx.domain, history: ctx.history, photo: ctx.photo, context: ctx.sources, signal: abort.signal })) {
        full += text;
        send('token', { text });
      }
      if (ctx.key) await cache.set(ctx.key, full);
    }
    const confidence = ai.computeConfidence(ctx.sources);
    await persist(req, ctx, { domain: domainLabel, summary: full, confidence, sources: publicSources(ctx.sources) });
    send('done', { chatId: ctx.chatId, confidence, cached });
  } catch (err) {
    if (!abort.signal.aborted) send('error', { message: err.expose ? err.message : 'Something went wrong while generating the answer.' });
  } finally {
    res.end();
  }
});

// ---------- Chat management (all scoped to the logged-in user) ----------
router.get('/history', async (req, res) => {
  const chats = await Query.find({ userEmail: req.user.email })
    .select('title question updatedAt createdAt')
    .sort({ updatedAt: -1, createdAt: -1 })
    .limit(100)
    .lean();
  res.json({ success: true, data: chats.map((c) => ({ _id: c._id, title: titleOf(c), updatedAt: c.updatedAt || c.createdAt })) });
});

const idParams = z.object({ id: z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id') });

router.get('/chats/:id', validate(idParams, 'params'), async (req, res) => {
  const chat = await Query.findOne({ _id: req.params.id, userEmail: req.user.email }).lean();
  if (!chat) throw new AppError(404, 'Chat not found');
  const messages = chat.messages?.length ? chat.messages : legacyMessages(chat);
  res.json({ success: true, data: { _id: chat._id, title: titleOf(chat), messages } });
});

router.patch('/chats/:id', validate(idParams, 'params'), validate(z.object({ title: z.string().trim().min(1).max(100) })), async (req, res) => {
  const chat = await Query.findOneAndUpdate({ _id: req.params.id, userEmail: req.user.email }, { title: req.body.title }, { new: true });
  if (!chat) throw new AppError(404, 'Chat not found');
  res.json({ success: true, data: { _id: chat._id, title: chat.title } });
});

router.delete('/chats/:id', validate(idParams, 'params'), async (req, res) => {
  const out = await Query.deleteOne({ _id: req.params.id, userEmail: req.user.email });
  if (!out.deletedCount) throw new AppError(404, 'Chat not found');
  res.json({ success: true });
});

module.exports = router;
