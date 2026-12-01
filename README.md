# 🧠 Laura

Laura is a full-stack AI agent that understands natural language, reasons about user intent, remembers user preferences and autonomously uses tools like Gmail, Google Calendar, long-term memory and web search to complete real-world tasks.

Rather than simply generating text, Laura plans actions, remembers meaninful context, selects the appropriate tools, executes them and responds with grounded, context-aware answers.

---

## ✨ Features

- 🧠 Context-aware natural language understanding
- 🤖 LLM-based intent classification using recent conversation context
- 🔀 Autonomous tool selection and orchestration
- ⚡ Real-time token streaming from Gemini to the frontend
- 📧 Gmail integration (read, draft, send and search emails)
- 📅 Google Calendar integration
- 🌍 Live web search for up-to-date information
- 📍 Location-aware search for nearby places and businesses
- 💾 Long-term memory with semantic retrieval
- 🧠 Selective memory retrieval to reduce unnecessary latency
- 💬 Persistent conversations, kept per account
- 🔐 Email and password accounts, with Google connect for Gmail and Calendar
- 🧩 Structured LLM outputs for reliable tool execution

---

## 💬 Example Requests

Laura can understand requests like:

- "Email Sarah thanking her for yesterday's interview."
- "Schedule lunch with James next Tuesday at noon."
- "Find coffee shops near me that are open now."
- "Remember that I prefer React over Angular."
- "what are my appointments for the next 7 days?"
- "What's the latest news about OpenAI?"

Laura automatically determines which tools are required and executes them before responding.

---

## ⚙️ How Laura Works

Each message passes through a contextual intent-routing pipeline that decides whether Laura should respond directly or invoke one of her tools

```text
User Message
      │
      ▼
Recent Conversation + User Context
      │
      ▼
LLM Intent Classification
      │
      ▼
Structured Intent Envelope
      │
      ├───────────────┬────────────────┐
      │               │                │
      ▼               ▼                ▼
 General Chat     Tool Execution   Memory Retrieval
                      │             when relevant
                      ▼                │
                Gmail / Calendar      │
                Web Search / etc.     │
                      │                │
                      └───────┬────────┘
                              ▼
                       Gemini Generation
                              │
                              ▼
                     Real-Time Streaming
                              │
                              ▼
                         Next.js UI
```

---

## 🏗️ Architecture

```text
                  Next.js Frontend
                        │
                  SSE Streaming
                        │
                        ▼
                 NestJS Backend
                        │
                        ▼
               Context + Intent Layer
                        │
             Gemini Intent Classifier
                        │
                        ▼
                 Intent Envelope
                        │
       ┌────────────────┼────────────────┐
       │                │                │
       ▼                ▼                ▼
 Memory Engine    Tool Orchestrator   LLM Response
       │                │                │
       ▼          ┌─────┼─────┐          │
 PostgreSQL       │     │     │          │
 Embeddings     Gmail Calendar Web       │
                    Search               │
       │                │                │
       └────────────────┴────────┬───────┘
                                ▼
                        Streaming Response
```

---

## 🛠️ Tech Stack

### Frontend

- Next.js
- React
- TypeScript
- Tailwind CSS

### Backend

- NestJS
- TypeScript
- PostgreSQL

### AI

- Gemini
- Contextual intent classification
- Structured JSON outputs
- Embeddings
- Semantic long-term memory
- Tool orchestration
- Streaming generation

### Infrastructure

- Vercel
- Render
- Neon PostgreSQL

---

## 📂 Project Structure

```
frontend/     Next.js application
backend/      NestJS API and AI agent
README.md
```

---

## 🚀 Running Locally

### 1. Start the database

```bash
docker compose up -d
```

Run database migrations:

```bash
cd backend
npm run db:migrate
```

### 2. Start the backend

```bash
cd backend
cp .env.example .env
```

Configure:

- `DATABASE_URL`
- `GEMINI_API_KEY`
- `GOOGLE_OAUTH_*`
- `GOOGLE_REDIRECT_URI` 
- `TAVILY_API_KEY`


Start the server:

```bash
npm run start:dev
```

Backend runs on **http://localhost:4000**

---

### 3. Start the frontend

```bash
cd frontend
cp .env.local.example .env.local
```

Configure:

```text
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
```

Start:

```bash
npm run dev
```

Frontend runs on **http://localhost:3000**. Create an account on the login page to start.

---

### 4. Google OAuth (Optional)

Enable the Gmail and Google Calendar APIs in Google Cloud, configure the Google OAuth environment variables, then sign in to Laura and connect your Google account to allow Laura to access Gmail and Google Calendar. Step-by-step: [`docs/oauth-google-setup.md`](docs/oauth-google-setup.md).

---

## 🧪 Tests

Unit tests run without a database:

```bash
cd backend
npm test
```

Integration tests run the real app against Postgres. They use their own database and clear its tables between tests, so they refuse to run against any database whose name doesn't contain `test`:

```bash
docker compose exec postgres createdb -U laura laura_test
cd backend
DATABASE_URL=postgres://laura:<your-password>@localhost:5432/laura_test npm run db:migrate
DATABASE_URL=postgres://laura:<your-password>@localhost:5432/laura_test npm run test:e2e
```

Browser tests (Playwright) drive the real sign-in screens and the chat in a browser. They start their own backend and frontend on ports 4100 and 3100, so a running dev server is not affected. They use the same kind of test database as above (it must be migrated already) and refuse any database whose name doesn't contain `test`. The AI model's reply is faked, so they need no Gemini key. They use your installed Google Chrome locally:

```bash
cd frontend
E2E_DATABASE_URL=postgres://laura:<your-password>@localhost:5432/laura_test npm run test:e2e
```

GitHub Actions runs the same checks on every push (see `.github/workflows/ci.yml`).

---

## 🚀 Deployment

| Layer | Platform |
|--------|----------|
| Frontend | Vercel |
| Backend | Render |
| Database | Neon PostgreSQL |

---


