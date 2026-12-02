# ✨ OmniSolve AI

A multilingual (English / Hindi / Gujarati) problem-solving assistant. Ask a question, attach an image, or upload your own
PDFs and notes, and get a structured answer **streamed live**, with **sources** when your documents were used.

**Stack:** React 19 + Vite · Node.js / Express 5 · MongoDB (Mongoose) · Google Gemini · optional Redis

```mermaid
flowchart LR
  U[React app] -- JWT + SSE --> A[Express API]
  A --> V[zod validation · rate limits · helmet]
  A --> M[(MongoDB: users, chats, documents, chunks)]
  A --> C{{Cache: memory or Redis}}
  A --> G[Gemini: chat + embeddings]
  subgraph RAG
    D[PDF/TXT/MD upload] --> K[chunk] --> E[embed] --> M
    Q[question] --> R[embed + cosine top-k] --> P[prompt context + citations]
  end
```

## Features
- **Auth:** email/password (bcrypt) and Google sign-in (ID token verified server-side), JWT sessions
- **Streaming chat:** token-by-token answers over Server-Sent Events, with abort on new chat / logout
- **RAG over your own documents:** upload PDF/TXT/MD → chunked → embedded (`gemini-embedding-001`) → retrieved per question → cited as sources
- **Caching:** repeated stateless questions are served from cache (in-memory TTL/LRU, or Redis when `REDIS_URL` is set)
- **Reliability:** retry with backoff, automatic fallback to a second Gemini model, bounded conversation history
- **Chat management:** rename, delete, history per user; image analysis; voice input in English / Hindi / Gujarati
- **Security:** per-user data isolation, rate limiting, input validation, upload limits, Helmet, restricted CORS

## Run locally
```bash
# 1. backend
cd backend
cp .env.example .env        # fill MONGO_URI, JWT_SECRET (>=32 chars), GEMINI_API_KEY, GOOGLE_CLIENT_ID
npm install
npm run dev                 # http://localhost:5000

# 2. frontend
cd ../frontend
cp .env.example .env        # VITE_API_URL, VITE_GOOGLE_CLIENT_ID
npm install
npm run dev                 # http://localhost:5173
```
Or everything at once: `docker compose up --build` (app on :8080).

Tests: `cd backend && npm test`

## API (all `/api/*` routes need `Authorization: Bearer <jwt>`)
| Method | Route | Purpose |
|---|---|---|
| POST | `/auth/register` · `/auth/login` | email/password → `{ token, user }` |
| POST | `/auth/google-login` | `{ credential }` (Google ID token) → `{ token, user }` |
| GET / PATCH | `/auth/me` | current user / update display name |
| POST | `/api/solve/stream` | multipart: `question`, `selectedDomain`, `chatId`, `photo` → SSE `meta` / `token` / `done` / `error` |
| POST | `/api/solve` | same, single JSON response |
| GET | `/api/history` | your chats (titles) |
| GET / PATCH / DELETE | `/api/chats/:id` | open / rename / delete a chat |
| GET / POST / DELETE | `/api/docs`, `/api/docs/:id` | manage knowledge-base documents |

## Design decisions and known limitations
- **JWT in `localStorage`.** Simple and works cross-origin, but readable by any XSS. The hardened option is an httpOnly cookie plus CSRF protection.
- **Vector search runs in the app** (cosine over a user's chunks, capped at 2,000). Fine for personal knowledge bases; for scale, move to MongoDB Atlas Vector Search.
- **Scanned PDFs** have no text layer and are rejected (OCR is not included).
- **`/auth/check-email` reveals whether an email is registered** (needed for the email-first login UI); it is rate limited.
- **"Source relevance" is shown only when documents were retrieved.** It is the mean similarity of the retrieved passages, not a claim about answer correctness.
- Cache is shared across users **only** for questions with no history, image, or document context.
