# ✨ OmniSolve AI

**An AI-powered multilingual problem-solving assistant built with React, Node.js, Express, MongoDB and Google Gemini.**

OmniSolve AI is an intelligent problem-solving platform that allows users to ask questions in **English, Hindi and Gujarati**, upload images, and interact with their own PDF and text documents to receive structured, AI-generated responses.

The platform supports real-time streaming responses, document-based retrieval with source citations, user authentication, chat history management and intelligent caching.

---

## 🚀 Key Features

- **Multilingual AI Assistant:** Ask questions and receive responses in English, Hindi and Gujarati.
- **AI-Powered Problem Solving:** Generate structured answers using Google Gemini models.
- **Real-Time Streaming:** Receive token-by-token responses using Server-Sent Events (SSE).
- **Image Understanding:** Upload images and ask questions about their contents.
- **Document-Based Question Answering (RAG):** Upload PDF, TXT and Markdown documents and retrieve relevant information with source citations.
- **Secure Authentication:** Email/password authentication using bcrypt and Google sign-in with server-side ID token verification.
- **Chat Management:** Create, rename, delete and access previous conversations.
- **Voice Input:** Ask questions using voice input in English, Hindi and Gujarati.
- **Intelligent Caching:** Reduce repeated API calls using in-memory caching or optional Redis.
- **Reliability:** Retry mechanisms, automatic model fallback and bounded conversation history.

---

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React 19, Vite |
| Backend | Node.js, Express 5 |
| Database | MongoDB, Mongoose |
| AI Integration | Google Gemini API |
| Embeddings | gemini-embedding-001 |
| Authentication | JWT, bcrypt, Google Sign-In |
| Data Validation | Zod |
| Caching | In-memory TTL/LRU, Redis (optional) |
| Communication | REST API, Server-Sent Events |
| Containerization | Docker, Docker Compose |

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    U[User] --> F[React Frontend]
    F -->|JWT Authentication + SSE| B[Express Backend]

    B --> V[Validation and Security]
    V --> A[Application Services]

    A --> DB[(MongoDB)]
    A --> C[Cache Layer]
    A --> G[Google Gemini API]

    subgraph RAG Pipeline
        D[PDF / TXT / MD Upload]
        D --> CH[Document Chunking]
        CH --> E[Generate Embeddings]
        E --> VS[(Document Chunks)]

        Q[User Question]
        Q --> QE[Question Embedding]
        QE --> S[Cosine Similarity Search]
        VS --> S
        S --> CTX[Retrieved Context and Citations]
    end

    CTX --> A
    G --> A
    A --> F
```

---

## 🧠 Retrieval-Augmented Generation (RAG)

OmniSolve AI implements a document-based question-answering pipeline that allows users to interact with their own uploaded knowledge sources.

**Workflow:**

1. Upload PDF, TXT or Markdown documents.
2. Extract document text and divide it into smaller chunks.
3. Generate embeddings using Google's `gemini-embedding-001` model.
4. Store document chunks and their embeddings in MongoDB.
5. Convert the user's question into an embedding.
6. Retrieve relevant document chunks using cosine similarity.
7. Pass the retrieved context to the Gemini model.
8. Generate an answer with source references when documents are used.

This approach enables users to obtain answers grounded in their uploaded documents.

---

## 🔄 Application Workflow

1. Users register or sign in using email/password or Google authentication.
2. Users submit questions, attach images or upload documents.
3. The backend validates requests and processes the relevant context.
4. Gemini generates responses based on the question and available context.
5. Responses are streamed to the frontend using SSE.
6. Conversations are stored and can be accessed through chat history.

---

## ⚙️ Getting Started

### Prerequisites

- Node.js and npm
- MongoDB instance
- Google Gemini API key
- Google OAuth Client ID (for Google sign-in)
- Docker and Docker Compose (optional)

### 1. Clone the repository

```bash
git clone https://github.com/RishabhV20/Omnisolve-AI.git
cd Omnisolve-AI
```

### 2. Backend Setup

```bash
cd backend
npm install
```

Create a `.env` file using the provided example:

```bash
cp .env.example .env
```

Configure the required environment variables:

```env
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_secure_secret_minimum_32_characters
GEMINI_API_KEY=your_gemini_api_key
GOOGLE_CLIENT_ID=your_google_client_id
```

Start the backend:

```bash
npm run dev
```

Backend runs at:

`http://localhost:5000`

### 3. Frontend Setup

Open another terminal:

```bash
cd frontend
npm install
```

Create the frontend environment file:

```bash
cp .env.example .env
```

Configure:

```env
VITE_API_URL=http://localhost:5000
VITE_GOOGLE_CLIENT_ID=your_google_client_id
```

Start the frontend:

```bash
npm run dev
```

Frontend runs at:

`http://localhost:5173`

### 4. Run Using Docker

Alternatively, start the application using Docker Compose from the project root:

```bash
docker compose up --build
```

The application is configured to run on port `8080`.

---

## 🔌 API Endpoints

All protected `/api/*` routes require:

`Authorization: Bearer <jwt>`

| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/register` | Register a new user |
| POST | `/auth/login` | Email/password login |
| POST | `/auth/google-login` | Google authentication |
| GET / PATCH | `/auth/me` | Get or update user profile |
| POST | `/api/solve/stream` | Stream AI-generated responses |
| POST | `/api/solve` | Generate a non-streaming response |
| GET | `/api/history` | Retrieve chat history |
| GET / PATCH / DELETE | `/api/chats/:id` | Manage conversations |
| GET / POST / DELETE | `/api/docs`, `/api/docs/:id` | Manage uploaded documents |

---

## 🛡️ Security and Reliability

- Password hashing using bcrypt.
- JWT-based authentication.
- Server-side Google ID token verification.
- Request validation using Zod.
- Rate limiting to protect API endpoints.
- Helmet security headers.
- Restricted CORS configuration.
- Per-user data isolation for conversations and documents.
- Upload size restrictions.
- Retry mechanisms with exponential backoff.
- Automatic fallback to a secondary Gemini model.

---

## 🧪 Testing

Run backend tests using:

```bash
cd backend
npm test
```

---

## ⚖️ Design Decisions and Known Limitations

- **JWT Storage:** JWT tokens are stored in localStorage. This simplifies cross-origin authentication but exposes tokens to potential XSS attacks. An httpOnly cookie-based approach with CSRF protection would provide stronger security.
- **Vector Search:** Cosine similarity search is performed within the application over each user's document chunks, with a limit of 2,000 chunks. MongoDB Atlas Vector Search would be a suitable option for larger-scale retrieval.
- **Scanned PDFs:** PDFs without an extractable text layer are not supported because OCR is not currently implemented.
- **Email Enumeration:** The `/auth/check-email` endpoint reveals whether an email is registered to support the email-first login experience. It is rate-limited.
- **Source Relevance:** The displayed relevance score represents the mean similarity of retrieved passages, not a guarantee of answer correctness.
- **Caching:** Cache sharing across users is restricted to questions without conversation history, images or document context.

---

## 🔮 Future Enhancements

- Integrate OCR for scanned PDF documents.
- Improve document retrieval using scalable vector search.
- Strengthen authentication with httpOnly cookies and CSRF protection.
- Expand supported languages.
- Improve AI response evaluation and retrieval quality.
- Deploy the application for public access.

---

## 👨‍💻 Developer

**Rishabh Vala**

B.Tech – Information and Communication Technology

**Project:** OmniSolve AI

[GitHub Profile](https://github.com/RishabhV20) · [Project Repository](https://github.com/RishabhV20/Omnisolve-AI)

---

*Built to make AI-powered problem solving and personal knowledge retrieval more accessible.*