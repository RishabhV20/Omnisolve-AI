const router = require('express').Router();
const multer = require('multer');
const mongoose = require('mongoose');
const { z } = require('zod');

const Doc = require('../models/Document');
const Chunk = require('../models/Chunk');
const { AppError } = require('../utils');
const { validate } = require('../middleware/validate');
const { uploadLimiter } = require('../middleware/rateLimit');
const rag = require('../services/ragService');

const MAX_DOCS_PER_USER = 10;
const ALLOWED = /\.(pdf|txt|md)$/i;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => (ALLOWED.test(file.originalname) ? cb(null, true) : cb(new AppError(400, 'Only .pdf, .txt and .md files are supported'))),
});

async function extractText(file) {
  if (/\.pdf$/i.test(file.originalname)) {
    if (file.buffer.subarray(0, 5).toString() !== '%PDF-') throw new AppError(400, 'This file is not a valid PDF');
    const { PDFParse } = require('pdf-parse');
    const parser = new PDFParse({ data: file.buffer });
    try {
      const { text } = await parser.getText();
      return text.replace(/^-- \d+ of \d+ --$/gm, ''); // drop the page markers pdf-parse inserts
    } catch {
      throw new AppError(422, 'Could not read this PDF');
    } finally {
      await parser.destroy().catch(() => {});
    }
  }
  return file.buffer.toString('utf8');
}

router.get('/', async (req, res) => {
  const docs = await Doc.find({ userId: req.user.id }).sort({ createdAt: -1 }).select('name size chunkCount createdAt').lean();
  res.json({ success: true, data: docs });
});

router.post('/', uploadLimiter, upload.single('file'), async (req, res) => {
  if (!req.file) throw new AppError(400, 'No file uploaded');
  if ((await Doc.countDocuments({ userId: req.user.id })) >= MAX_DOCS_PER_USER) {
    throw new AppError(413, `You can store up to ${MAX_DOCS_PER_USER} documents. Delete one first.`);
  }
  const text = await extractText(req.file);
  const userId = new mongoose.Types.ObjectId(req.user.id);
  const doc = await Doc.create({ userId, name: req.file.originalname, size: req.file.size, chunkCount: 0 });
  try {
    const chunkCount = await rag.ingestDocument({ userId, docId: doc._id, docName: doc.name, text });
    doc.chunkCount = chunkCount;
    await doc.save();
  } catch (err) {
    // roll back so a failed upload never leaves a half-indexed document behind
    await Chunk.deleteMany({ docId: doc._id });
    await doc.deleteOne();
    throw err;
  }
  res.status(201).json({ success: true, data: { _id: doc._id, name: doc.name, size: doc.size, chunkCount: doc.chunkCount } });
});

router.delete('/:id', validate(z.object({ id: z.string().refine((v) => mongoose.isValidObjectId(v)) }), 'params'), async (req, res) => {
  const doc = await Doc.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
  if (!doc) throw new AppError(404, 'Document not found');
  await Chunk.deleteMany({ docId: doc._id, userId: req.user.id });
  res.json({ success: true });
});

module.exports = router;
