# AGENTS.md — AnythingLLM

Guidance for AI coding agents (opencode, etc.) working in this repo.

## What This Is

AnythingLLM v1.15.0 — full-stack RAG chatbot for private documents. Monorepo, 3 services + shared pieces. `type: "module"` (ESM). Node **18** required (`.nvmrc` = v18.18.0, `mise.toml` pins node 18). This fork adds custom PDF extraction + RAG retrieval improvements for CBS banking manuals (see [Custom Work](#custom-work-this-fork)).

## Architecture — 3 Services

| Service | Port | Dir | Role |
|---------|------|-----|------|
| **frontend** | 3000 | `frontend/` | Vite + React UI |
| **server** | 3001 | `server/` | Express API, chat, auth, vector DB orchestration, embedding, chunking |
| **collector** | 8888 | `collector/` | Document ingestion — PDF/docx/audio/etc → text |

Each has its own `package.json`, `node_modules`, `.env`, lint config. **Install/run per-service.**

Data flow: upload → **collector** extracts text → **server** chunks (TextSplitter) + embeds → vector DB (LanceDB default) → chat retrieves top-k chunks → LLM answers.

## Dev Setup

First time:
```bash
yarn setup            # installs all 3 services + copies .env files + prisma setup
```

Env files (created by `yarn setup:envs`):
- `frontend/.env`
- `server/.env.development`  ← dev server reads THIS, not `.env` (NODE_ENV=development)
- `collector/.env`
- `docker/.env`

Run all services (this fork uses tmux script):
```bash
./start.sh            # kills ports 3000/3001/8888, starts 3 tmux windows, health-checks
tmux attach -t anythingllm   # view logs
```
Logs also tee to `/tmp/anyllm-{server,frontend,collector}.log`.

Upstream alternative (separate terminals):
```bash
yarn dev:server
yarn dev:frontend
yarn dev:collector
# or: yarn dev   (concurrently)
```

Health: `curl http://localhost:3001/api/ping`

## Commands

```bash
# Lint (per-service, from root)
yarn lint             # fixes
yarn lint:ci          # check only

# Tests — Jest lives in ROOT package.json, NOT server/. Run from repo root:
yarn test
# server/ has NO test script. Root node_modules/jest must be installed (yarn install at root).

# Prisma (server DB — SQLite at server/storage/anythingllm.db)
yarn prisma:generate
yarn prisma:migrate
yarn prisma:seed
yarn prisma:setup     # all three
yarn prisma:reset     # truncates db + re-migrates
```

## Key Directories

**server/utils/**
- `TextSplitter/index.js` — chunking. Has custom `injectSectionHeadings()`. Defaults: chunkSize **2000**, chunkOverlap **200** (upstream was 1000/20).
- `vectorDbProviders/` — LanceDB (default/active), Pinecone, Chroma, etc.
- `EmbeddingEngines/` — native, OpenAI, BGE-M3 (active), etc.
- `AiProviders/` — LLM backends.
- `EmbeddingWorkerManager.js` — native embedder fast-path (parallel workers).
- `helpers/`, `agents/`, `MCP/`, `chats/`.

**collector/processSingleFile/convert/**
- `asPDF/` — custom PDF pipeline.
  - `PDFLoader/pdfExtractor.js` — best-available extractor selection.
  - `PDFLoader/extractors/pdftotextExtractor.js` — Poppler `pdftotext -layout` (preserves column layout, 5x faster + ~20% more chars vs pdf-parse).
  - `PDFLoader/extractors/pdfParseExtractor.js` — pdf-parse fallback.
  - `asPDF/index.js` — runs full-page OCR (Tesseract via pdftoppm) + merges with text layer.
- `asDocx.js asXlsx.js asImage.js asAudio.js asEPub.js` etc.

**server/prisma/** — schema + migrations. SQLite dev DB in `server/storage/`.

## Custom Work (This Fork)

RAG retrieval fixes for CBS banking manuals (commit `98a5b0a0`):

1. **Section heading injection** — `TextSplitter.injectSectionHeadings()` prepends section heading to each chunk at embed time. Fixes semantic-overlap retrieval failures (e.g. "close locker account" wrongly matching "discontinue"/"change status" sections).
2. **Chunk defaults bumped** — size 1000→2000, overlap 20→200.
3. **asPDF merge fix** — OCR screenshot content was silently dropped when text layer ≥100 chars. Now always merges OCR + text layer, no drop.
4. **BGE-M3 embedder** — 16,000 char limit (but chunk default still 2000).
5. **Full-page OCR** — parallel Tesseract workers, pdftoppm rendering, for screenshot-heavy PDFs.

Docker image adds `poppler-utils` + `tesseract-ocr` (needed for pdftotext + OCR).

### Document delivery in chat (`document-server` agent tool)
6. **Original file preservation** — `collector/utils/files/index.js#preserveOriginalFile()` copies the uploaded PDF to `server/storage/original-documents/` before the hotdir copy is trashed. The relative path is stored in the document JSON as `originalFilePath` (new optional field — `REQUIRED_FILE_OBJECT_FIELDS` unchanged). Skipped for `parseOnly` DnD context files and `absolutePath` sync integrations.
7. **LLM tool** — `server/utils/agents/aibitat/plugins/document-server/` exposes two sub-tools (`document-server#list-documents`, `document-server#serve-document`). Added to `DEFAULT_SKILLS` in `defaults.js`, so enabled in every workspace. `serve-document` emits a `fileDownloadCard` socket event + registers a `WorkspaceDocumentDownload` output (payload carries `workspaceDocId` + `workspaceSlug` instead of `storageFilename`).
8. **Download endpoints** — `server/endpoints/workspaceDocuments.js` adds `GET /api/workspace/:slug/documents` (list) and `GET /api/workspace/:slug/documents/:docId/download` (file stream). Auth is workspace membership via `validWorkspaceSlug`, separate from `agentFileServer.js`'s chat-output ownership model.
9. **Frontend** — `FileDownloadCard` branches on payload shape (workspace doc vs agent-generated file). `frontend/src/models/workspaceDocuments.js` is the API client. `DocumentsSidebar` (chat settings menu → "Documents") lists all workspace docs with download buttons; reuses the `SourcesSidebar` slide-in pattern.
10. **Backfill** — existing documents uploaded before this feature have `hasOriginal: false`. To make them downloadable, re-upload (delete + re-add in Manage Workspace).

### Gotchas
- **Chunking happens at server embed time**, NOT during PDF extraction in collector.
- Chunk size controlled by single env var `text_splitter_chunk_size`. Default resolution: DB setting → embedder limit → 1000.
- **Changing `text_splitter_chunk_size` OR `text_splitter_chunk_overlap` PURGES the entire vector cache** — all docs must re-embed.
- `DEBUG_PDF=true` in `collector/.env` enables PDF extraction debug logs.
- Dev collector loads `.env.development` when NODE_ENV=development (dotenv), else `.env`.
- After chunk/heading changes: re-ingest docs (unpin + re-pin in UI) to rebuild embeddings.

## Conventions

- **ESM everywhere** (`type: "module"`).
- Prettier + ESLint per service. Config: `.prettierrc`, `eslint.config.js` (root), per-service `eslint.config.mjs`.
- `.editorconfig` present — respect it.
- Vector cache lives in `server/storage/` — don't commit DB/vector artifacts (`.gitignore` excludes them). Ingested PDF JSONs in `server/storage/documents/custom-documents/` are gitignored.
- Test files: `server/__tests__/`, `collector/__tests__/`. Jest from root only.

## Deployment

- **Railway** — `railway.toml`: Dockerfile at `docker/Dockerfile`, healthcheck `/api/ping`, restart on_failure. Auto-deploys on push to configured branch.
- Docker: `docker/` dir. `BARE_METAL.md` for non-docker install.
- Prod: `yarn prod:server` (server), `yarn prod:frontend` (build).

## When Making Changes

1. PDF extraction → `collector/processSingleFile/convert/asPDF/`.
2. Chunking / RAG retrieval quality → `server/utils/TextSplitter/index.js`.
3. Embedding → `server/utils/EmbeddingEngines/` + `EmbeddingWorkerManager.js`.
4. Vector DB ops → `server/utils/vectorDbProviders/` (LanceDB active).
5. Run `yarn test` from root after TextSplitter changes (15 tests cover injection + defaults).
6. Chunk-setting changes require full re-ingest to take effect.

### Single-Workspace Ephemeral Chat (Current Session)

11. **Simplified chat** — `frontend/src/pages/Main/Home/index.jsx` rewritten to render `ChatContainer` directly with `ephemeral={true}`. No thread creation needed — chats stream against the global workspace in real-time. `NEW_TEMP_CHAT_EVENT` resets the ephemeral chat state.

12. **Sidebar rewrite** — `frontend/src/components/Sidebar/index.jsx` simplified with collapsible sidebar (`ToggleSidebarButton`), "New Chat" button, and now a **"Documents" button** linking directly to `/settings/documents`.

13. **TTSProvider fix** — `frontend/src/pages/Main/Home/index.jsx` wraps `ChatContainer` in `<TTSProvider>` to prevent "useTTSProvider must be used within a TTSProvider" error.

14. **RAG retrieval fix** — `server/utils/helpers/globalWorkspace.js` global workspace now uses `chatMode: "chat"` instead of `"automatic"`. The `"automatic"` mode triggered the agent path (via `chat/agents.js#grepAgents()`) which skips vector DB similarity search entirely, and the `rag-memory` tool is additionally stripped from ephemeral workspaces in `defaults.js`. With `"chat"` mode, the standard RAG pipeline (`stream.js`) always runs `performSimilaritySearch()` and injects relevant chunks into the prompt.

15. **Upload progress bars** — `frontend/src/pages/GeneralSettings/Documents/index.jsx` now uses `XMLHttpRequest` for file uploads with real byte-level progress tracking. Shows three phases:
   - **Uploading** — blue progress bar with percentage
   - **Processing** — purple indeterminate bar (collector extraction + OCR)
   - **Embedding** — connects to SSE endpoint (`/workspace/:slug/embed-progress`) for chunk-level progress during vector embedding
   Completed files show a green checkmark for 4 seconds before fading out. Collector PDF pipeline (`collector/processSingleFile/convert/asPDF/index.js`) enhanced with timing logs for text extraction, OCR, and merge phases.

16. **OpenRouter BGE-M3 embedder** — Switched from `native` (local ONNX BGE-M3) to `openrouter` with model `baai/bge-m3`. Set via `server/.env`: `EMBEDDING_ENGINE='openrouter'` and `EMBEDDING_MODEL_PREF='baai/bge-m3'`. Requires `OPENROUTER_API_KEY` in `server/.env`.

17. **RAG-only answers** — Three changes enforce that the LLM answers only from embedded document data, never its own knowledge:
    - `server/models/systemSettings.js:38-39` — `saneDefaultSystemPrompt` updated to mandate context-only answering ("document-based Q&A assistant", "ONLY the provided Context", "never use external knowledge").
    - `server/utils/chats/stream.js:230` — empty-context refusal extended from `chatMode === "query"` to ALL modes. If no RAG context found after similarity search + pinned docs + parsed files + backfill, the LLM is never called — instead a refusal message ("No relevant information in this workspace") is returned.
    - `server/utils/chats/stream.js:271-275` — when context exists, a hard instruction is appended to the system prompt right before the `#appendContext()` section: "MUST answer using ONLY the Context information provided below. Never use outside knowledge."

### "Document Processor Offline" Troubleshooting
- Frontend checks `/api/system/document-processing-status` which calls `CollectorApi.online()` fetching `http://0.0.0.0:8888`.
- Collector must be running on port 8888. Verify: `curl -sf http://localhost:8888/` should return 200.
- Check `/tmp/anyllm-collector.log` for startup errors (only populated when using `start.sh`).
- Common causes: collector not started, port mismatch (check `COLLECTOR_PORT` env var), browser cache (hard refresh), or CORS (server has `cors({ origin: true })` in `server/index.js:67`).
- For upload flow issues: try a direct upload via curl to isolate frontend vs server: `curl -X POST http://localhost:3001/api/workspace/__global__/upload-and-embed -F "file=@/path/to/test.pdf"`

### Gotchas (Updated)

- **Changing embedding engine or model via .env edit directly (not UI) bypasses `handleVectorStoreReset()`** — you must manually delete `server/storage/lancedb/` to clear old vector tables before uploading. Otherwise LanceDB will fail with Arrow schema errors about incompatible dimensions or empty UTF-8 buffers.
- **Upload progress bar syntax fix** — `frontend/src/pages/GeneralSettings/Documents/index.jsx` line 152 had `});` instead of `);` after `xhr.ontimeout` arrow function (extra `}` before closing paren).
- Global workspace (`__global__`) must use `chatMode: "chat"` for RAG to work. `"automatic"` mode routes through the agent pipeline which does NOT perform automatic vector DB retrieval — the LLM must explicitly call the `rag-memory` tool, which is disabled for ephemeral workspaces.
- After changing global workspace chat mode, you must also update the DB: `UPDATE workspaces SET chatMode = 'chat' WHERE slug = '__global__';`
- The Server-side log will show `[AgentHandler] ... attached document-server` etc. if the agent pipeline is active. To verify RAG is working, look for `[VectorDB]` or similarity search log lines.
- **RAG-only refusal applies in ALL chat modes** — the empty-context guard at `server/utils/chats/stream.js:230` now fires for "chat" mode too. If no context is found, the LLM is never called.
- System prompt location: `server/models/systemSettings.js:38` (`saneDefaultSystemPrompt`), overridable per workspace via `workspace.openAiPrompt`. Context instruction at `stream.js:271-275`.
