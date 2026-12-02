const { GoogleGenAI } = require('@google/genai');
const Chunk = require('../models/Chunk');
const { config } = require('../config/env');
const { AppError } = require('../utils');

const EMBED_DIM = 768;
const MAX_CHUNKS_PER_DOC = 400;
const MAX_CHUNKS_PER_USER = 2000;

/** Paragraph-aware chunking with overlap. Pure function (unit tested). */
function chunkText(text, size = 1000, overlap = 150) {
  const clean = String(text || '').replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) return [];
  const paragraphs = clean.split(/\n\n/).flatMap((p) => {
    if (p.length <= size) return [p];
    // hard-split very long paragraphs on sentence boundaries, then by length
    const out = [];
    let buf = '';
    for (const s of p.split(/(?<=[.!?।])\s+/)) {
      if ((buf + ' ' + s).length > size && buf) {
        out.push(buf);
        buf = s;
      } else buf = buf ? buf + ' ' + s : s;
      while (buf.length > size) {
        out.push(buf.slice(0, size));
        buf = buf.slice(size);
      }
    }
    if (buf) out.push(buf);
    return out;
  });

  const chunks = [];
  let current = '';
  for (const p of paragraphs) {
    if (current && (current + '\n\n' + p).length > size) {
      chunks.push(current);
      const tail = current.slice(-overlap);
      current = tail + '\n\n' + p;
    } else {
      current = current ? current + '\n\n' + p : p;
    }
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

let client;
function getClient() {
  if (!config.geminiKey) throw new AppError(503, 'Document search needs GEMINI_API_KEY to be configured on the server.');
  if (!client) client = new GoogleGenAI({ apiKey: config.geminiKey });
  return client;
}

async function embed(texts, taskType) {
  const ai = getClient();
  const vectors = [];
  for (let i = 0; i < texts.length; i += 50) {
    const batch = texts.slice(i, i + 50);
    const res = await ai.models.embedContent({
      model: config.embeddingModel,
      contents: batch,
      config: { taskType, outputDimensionality: EMBED_DIM },
    });
    if (!res.embeddings || res.embeddings.length !== batch.length) {
      throw new AppError(502, 'Embedding service returned an unexpected response.');
    }
    vectors.push(...res.embeddings.map((e) => e.values));
  }
  return vectors;
}

async function ingestDocument({ userId, docId, docName, text }) {
  const chunks = chunkText(text);
  if (!chunks.length) throw new AppError(422, 'No readable text found in this file (scanned PDFs need OCR first).');
  if (chunks.length > MAX_CHUNKS_PER_DOC) throw new AppError(413, `Document too large (max about ${MAX_CHUNKS_PER_DOC}k characters).`);

  const existing = await Chunk.countDocuments({ userId });
  if (existing + chunks.length > MAX_CHUNKS_PER_USER) throw new AppError(413, 'Your knowledge base is full. Delete a document first.');

  const vectors = await embed(chunks, 'RETRIEVAL_DOCUMENT');
  await Chunk.insertMany(
    chunks.map((t, idx) => ({ userId, docId, docName, idx, text: t, embedding: vectors[idx] })),
    { ordered: false }
  );
  return chunks.length;
}

/**
 * Returns the top-k most similar chunks for the query: [{ docName, text, score }].
 * Similarity is computed in the app (fine up to a few thousand chunks per user).
 * To scale further, store embeddings in MongoDB Atlas Vector Search and replace the loop with $vectorSearch.
 */
async function retrieve({ userId, query, k = 4, minScore = 0.5 }) {
  if (!query || !query.trim()) return [];
  const [qv] = await embed([query.slice(0, 2000)], 'RETRIEVAL_QUERY');
  const all = await Chunk.find({ userId }).select('docName text embedding').lean();
  return all
    .map((c) => ({ docName: c.docName, text: c.text, score: cosine(qv, c.embedding) }))
    .filter((c) => c.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

module.exports = { chunkText, cosine, ingestDocument, retrieve };
