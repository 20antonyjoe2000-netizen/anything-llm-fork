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
mise use node@18 && yarn test   # Node 18 REQUIRED — jsonwebtoken→buffer-equal-constant-time crashes on Node >= 19
# (server boot also hard-exits on Node >= 19 — see server/index.js top)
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
- `chats/multiSourceAssembler.js` — Phase 7A: rebalances retrieved context by evidence role (policy/procedure/operations/artifact/supporting).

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
- **Effective chunk overlap is 200** (DB row `text_splitter_chunk_overlap=200`, lance fallback 200). AGENTS.md's older "20" claims are stale.
- **Page boundaries ARE preserved** — `asPDF` joins pages with `\f`; `lance/index.js` splits per page and tags `pageNumber` (1 for single-page PDFs, null for non-PDF). "Open PDF at cited page" depends on this.
- `DEBUG_PDF=true` in `collector/.env` enables PDF extraction debug logs.
- **Full-page OCR is gated on text quality** (`asPDF/index.js`): skipped when the best extractor scores ≥0.4 with ≥100 chars. `PDF_ALWAYS_OCR=true` in `collector/.env` forces OCR on every PDF (screenshot-heavy corpora).
- Dev collector loads `.env.development` when NODE_ENV=development (dotenv), else `.env`.
- After chunk/heading changes: re-ingest docs (unpin + re-pin in UI) to rebuild embeddings.
- **Supersession/library metadata is persisted to the on-disk JSON** (PATCH + bulk-metadata write back through `persistMetadataToJson`), so delete+re-add no longer loses it.
- **`suggest-metadata` is admin/manager-only** and its LLM classification is gated by `metadata_suggest_llm` system setting (default enabled). Regex fallback always runs.
- **Chat context is role-separated**: retrieved document text is delivered as a dedicated untrusted-data user message (`untrustedContext.js`), not appended to the system prompt. Prompt-injection via documents is mitigated at the message layer.
- **Orphan vectors silently pollute retrieval** — deleted documents can leave stale chunks in LanceDB when `deleteDocumentFromNamespace`'s `DocumentVectors.where({docId})` lookup returns 0 rows (it early-returns without touching LanceDB) or the delete path never reaches it. A deleted mega-doc (`ilovepdf_merged.pdf`, 872 chunks) once out-ranked the correct answer chunk for every DEVA query → LLM said "I don't have enough information" despite the answer being present at score 0.58 > threshold 0.25. Fixed: `jobs/cleanup-orphan-documents.js` (runs every 12h) now sweeps each workspace namespace and deletes LanceDB rows whose `workspaceDocId` has no `workspace_documents` row — delete by vector row `id IN (...)` (a `"workspaceDocId" IN (...)` predicate silently no-ops on lancedb 0.15). After any doc deletion that seems to leave phantom results, re-run `node jobs/cleanup-orphan-documents.js` or verify with a namespace scan (`table.query().limit(1e6).toArray()` grouped by `workspaceDocId` vs DB docIds).
- **Retrieval eval harness** — `server/scripts/eval-retrieval.js` + `eval-goldset.json` (20 banking queries with judged best source). Baseline at threshold 0.25 / no rerank: **75% top-1, 90% top-4, mean nDCG@4 1.571**. Measured: BGE-M3 scores cluster 0.5–0.7 so thresholds 0.25–0.5 are equivalent (0.6 → 65%, 0.7 → 20%); rerank does NOT help on this corpus (top-4 drops to 85%, nDCG 1.534, +4.4s/query). Use `node scripts/eval-retrieval.js [--threshold N] [--rerank]` as the regression gate for any retrieval change.
- **Multi-source assembler real cap** — `assembleMultiSourceContext(sources, { budget })` now genuinely caps a role-dominant window to `workspace.topN` (stream.js passes it) and orders the final result score-descending (strongest evidence = citation [1]), while still guaranteeing at least one source per active role. 22 unit tests.
- **Supersession force-include** — when a successor doc's chunks score below the similarity threshold (rewritten vocabulary), `expandWithSuccessorChunks` re-queries that single doc with `threshold: 0` (`includeDocIds`) so the CURRENT rule is never silently absent. Also fixed a latent bug: the resolver imported `../vectorDbProviders` (a dir with no index.js) so expansion ALWAYS silently failed — now uses `getVectorDbClass()`.
- **Duplicate uploads are rejected** — `upload-and-embed` computes a sha256 `contentHash` (persisted to the collector JSON + DB metadata) and returns 409 on identical re-uploads; `Document.addDocuments` skips docpaths that already have a row in the workspace. `update-embeddings` delete+add still works.
- **Chunk-setting changes now drop LanceDB too** — `text_splitter_chunk_size`/`overlap` validators call `resetVectorStoreForChunkSettings()` (purges cache + drops namespaces + clears `document_vectors`, keeps `workspace_documents` rows), so old chunks don't silently mix with new ones.
- **Embed progress is per-(workspace,file)** — `global.__embeddingProgress` is a Map, not a single object, so concurrent uploads don't corrupt each other's SSE progress. Embed worker re-checks cancellation before recreating a DB row (no half-indexed resurrection). OpenRouter embedder retries 429/5xx batches with exponential backoff (3 attempts).
- **Node >= 19 is unsupported**: server hard-exits at boot (`server/index.js`) and jest fails (`buffer-equal-constant-time`). Use Node 18 via `mise use node@18`.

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
7. Multi-source context assembly → `server/utils/chats/multiSourceAssembler.js`.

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

---

## Phase Implementation History

### Phase 1 — Staff UI Shell (Complete)

Redesigned the frontend from a generic ChatGPT clone into an Indian Bank Staff Knowledge & Operations Assistant.

**New files:**
- `frontend/src/components/AssistantBadge/index.jsx` — replaces model picker pill; shows "Indian Bank Knowledge Assistant" + derived KB-updated date
- `frontend/src/pages/KnowledgeLibrary/index.jsx` — staff Knowledge Library page (PrivateRoute, read-only doc list with search + download)

**Modified files:**
- `frontend/src/components/Sidebar/index.jsx` — sectioned nav (MAIN/KNOWLEDGE), Indian Bank branding, sidebar sync, removed dead bookmark/chat-history links
- `frontend/src/components/WorkspaceChat/ChatContainer/index.jsx` — removed WorkspaceModelPicker, replaced with AssistantBadge; quick actions now wired to sendCommand
- `frontend/src/components/lib/QuickActions/index.jsx` — replaced dev-only actions (Create Agent / Edit Workspace / Upload Document) with staff actions (Browse Documents + preset banking questions for KYC/Locker/CBS)
- `frontend/src/components/lib/SuggestedMessages/index.jsx` — sensible default banking questions when none configured
- `frontend/src/utils/paths.js` — added `documents()` → `/documents`
- `frontend/src/main.jsx` — added `/documents` route
- `frontend/src/locales/en/common.js` — new `sidebar`, `assistant`, `knowledge`, staff `main-page.*` keys

**Routes:** `/documents` — staff Knowledge Library.

### Phase 2 — Document Classification + Knowledge Library (Complete)

Added document library metadata (documentType, department, documentNumber, issueDate) and built the categorized Knowledge Library with admin management UI.

**Backend — Metadata model:**
- Four optional fields stored in the existing `workspace_documents.metadata` JSON blob (backwards-compatible, no Prisma migrations)
- `server/models/documents.js` — `libraryMetadata()` helper normalizes missing → `"other"`/`null`; vector-leak guard strips library keys before LanceDB call (prevents Arrow schema issues)
- `server/endpoints/workspaceDocuments.js` — list response extended with 4 fields; `PATCH /workspace/:slug/documents/:docId/metadata` (single edit, admin+manager); `PATCH /workspace/:slug/documents/bulk-metadata` (bulk docType+department)
- `server/endpoints/workspaces.js` — upload endpoint forwards `request.body.metadata` to collector
- All 9 collector converters (`asPDF/asDocx/asXlsx/...`) write the 4 keys from `metadata.X || default` into on-disk JSON

**Frontend — Knowledge Library (reusable components in `frontend/src/components/knowledge/`):**
- `DocumentTypeBadge`, `DocumentRow`, `KnowledgeTabs`, `KnowledgeSearch`, `KnowledgeHeader`, `KnowledgeFilters`, `DocumentEmptyState`, `DocumentSkeletonRows`
- Nested routes: `/documents`, `/documents/circular`, `/documents/sop`, `/documents/cbs-manual`, `/documents/form` — all use one reusable `KnowledgeLibrary` page
- Client-side search/filter by title, documentNumber, department; sort by issueDate desc with fallback
- Sidebar: KNOWLEDGE section with Circulars / SOPs / CBS Manuals / Forms & Downloads (each → `/documents/:type`)

**Frontend — Admin Document Management:**
- Upload classification: collapsible fields (Document Type dropdown + Department/Document Number/Issue Date inputs) below dropzone
- Per-document metadata editor modal (`EditMetadataModal`)
- Bulk tagging: checkboxes on rows + sticky action bar + confirm modal (`BulkConfirmModal`)

**Routes:** `/documents` (all), `/documents/circular`, `/documents/sop`, `/documents/cbs-manual`, `/documents/form`.

### Phase 3 — Page-Aware Chunking + PDF Viewer (Complete)

Built the provenance chain from retrieved chunk → source card → PDF page. Added `react-pdf` dependency.

**Backend — Page provenance + stable doc identity:**
- `server/models/documents.js` — injects `workspaceDocId` into data before vector call (stable doc identity on every new chunk record)
- `server/utils/vectorDbProviders/lance/index.js` — page-aware chunking: pre-splits `pageContent` by `\f` (form feed), chunks each page separately, tags each vector record with `pageNumber: N`. Falls through gracefully for non-PDF docs (pageNumber: null).
- `server/utils/TextSplitter/index.js` — added `pageNumber` to `buildHeaderMeta` PLUCK_MAP
- `server/utils/chats/stream.js` — post-retrieval source enrichment: derives `pageNumber`, `workspaceDocId` (title→docId Prisma fallback for legacy vectors with title-collision safety), `workspaceSlug`

**Frontend — PDF viewer + enriched citations:**
- `frontend/package.json` — added `react-pdf` v10.4.1
- `frontend/src/components/WorkspaceChat/ChatContainer/PDFViewerSidebar/index.jsx` — side-panel PDF viewer with toolbar (page nav, zoom +/- %, download, close), loading/error states; opens at cited page number
- `frontend/src/components/WorkspaceChat/ChatContainer/ChatSidebar/index.jsx` — added `"pdfViewer"` type + `usePDFViewerSidebar` hook
- `frontend/src/components/WorkspaceChat/ChatContainer/index.jsx` — mounts `<PDFViewerSidebar />`
- `frontend/src/components/WorkspaceChat/ChatContainer/ChatHistory/Citation/index.jsx` — `combineLikeSources` preserves `workspaceDocId`/`workspaceSlug`/`pageNumber`; `CitationDetailModal` shows "Page {N}" + "Open PDF" button
- `frontend/src/components/WorkspaceChat/ChatContainer/SourcesSidebar/SourceItem/index.jsx` — shows "Page {N}" + "Open PDF" button
- `frontend/src/components/knowledge/DocumentRow.jsx` — added "View" button (opens PDF in new tab)

**No changes to:** RAG pipeline (streaming, embeddings, retrieval), TextSplitter core, ingestion, OCR, auth.

### Phase 3.1 — Inline `[N]` Citations (Complete)

Goal: Render clickable `[1]`, `[2]`, `[N]` markers inside AI answer text that map to sources in the citation sidebar.

**How it works:**
- The LLM is instructed (via `saneDefaultSystemPrompt` and a numbered source list in `contextInstruction`) to emit `[N]` markers referencing individual evidence chunks
- `[N]` maps to the N-th source in the `sources[]` array (excluding backfilled history sources — only current-turn evidence gets citation numbers)
- A DOM post-processor (`InlineCitations`) walks the rendered message text nodes after `DOMPurify.sanitize` and replaces `[N]` patterns with clickable `<span class="inline-citation">` elements
- Clicking `[N]` opens the `SourcesSidebar` and dispatches a `anythingllm:focus-citation` CustomEvent
- `SourcesSidebar` listens for that event, finds the grouped source containing the chunk, scrolls it into view, and highlights the specific evidence item
- Each evidence item inside a grouped source retains its own `citationIndex` and `pageNumber`, so `Open Source` uses the selected chunk's page (not the grouped source's page)
- Hover shows a native `title` tooltip with `"{title} — Page {pageNumber}"` — zero network requests, purely from in-memory `sources[]`
- Invalid `[N]` (N > sources.length) stays as literal text — no crash, no click
- Backfilled history sources are never numbered or rendered as citations

**Architecture decisions:**
- Individual evidence identity is preserved via `citationIndex` on each chunk inside `combineLikeSources`. `[1]` and `[2]` can reference different pages of the same document.
- Citation→sidebar communication uses `window.dispatchEvent(new CustomEvent("anythingllm:focus-citation", {...}))` — isolated transient UI, not persisted state.
- `RenderChatContent` memoization uses a lightweight `sourceSignature` string (not deep comparison of source objects).
- The LLM sees both the context chunks (for comprehension) and a numbered source list (for citation references). Only sources from the current turn (not backfill) are numbered.

**Files created:**
- `frontend/src/components/WorkspaceChat/ChatContainer/ChatHistory/InlineCitations/index.jsx` — DOM post-processor that walks text nodes, replaces `[N]` with clickable spans, handles click→sidebar and hover→tooltip

**Files modified:**
- `server/models/systemSettings.js:38-39` — appended citation instruction to `saneDefaultSystemPrompt`
- `server/utils/chats/stream.js:305-317` — adds numbered source list to `contextInstruction` from the `sources[]` array (which already excludes backfill)
- `frontend/src/components/WorkspaceChat/ChatContainer/ChatHistory/Citation/index.jsx:110-136` — `combineLikeSources` stamps `citationIndex` on each source before grouping, preserves it per chunk
- `frontend/src/components/WorkspaceChat/ChatContainer/ChatHistory/HistoricalMessage/index.jsx` — passes `sources` to `RenderChatContent`, wraps rendered content in `<InlineCitations>`, uses `sourceSignature` for memo
- `frontend/src/components/WorkspaceChat/ChatContainer/SourcesSidebar/index.jsx` — registers `anythingllm:focus-citation` listener, scrolls grouped card into view, highlights evidence
- `frontend/src/components/WorkspaceChat/ChatContainer/SourcesSidebar/SourceItem/index.jsx` — renders inner evidence items with citation indices, uses selected chunk's pageNumber for Open Source, highlights focused evidence
- `frontend/src/index.css` — added `.inline-citation` styles

**Risk:** LLM compliance with citation numbering is not guaranteed. The system prompt is a strong signal but some models may ignore `[N]` markers. Fallback: the sidebar-based citation UX works regardless of inline markers. Inline markers that are emitted correctly become clickable; invalid markers remain as literal text.

### Phase 4 — Bookmarks + Chat History + Personal Section (Deferred, Not Implemented)

Goal: Personal productivity features in the sidebar (Bookmarks, Chat History), plus backend support.

**Required backend work (new Prisma models + endpoints):**

1. **Bookmarks model** — new Prisma model:
   ```
   model user_bookmarks {
     id          Int      @id @default(autoincrement())
     userId      Int
     documentId  String?  // workspace docId (nullable for chat bookmarks)
     chatMessageId Int?   // workspace_chats id (nullable for document bookmarks)
     createdAt   DateTime @default(now())
     user        users    @relation(fields: [userId], references: [id], onDelete: Cascade)
   }
   ```
   - `userId` references `users.id` (staff-level bookmarks)
   - At least one of `documentId` or `chatMessageId` must be present
   - Bookmarks are user-scoped (not shared)

2. **Chat history aggregation endpoint** (`POST /workspace/:slug/threads` exists but scoped per-workspace):
   Add a cross-workspace endpoint: `GET /user/:userId/chats?since=` returning all chats for the user across all workspaces they have access to. Currently only the global workspace (`__global__`) is used in this fork, so a simpler per-workspace thread list may suffice if the global workspace starts persisting chats.

3. **Global workspace persistence**: Currently the global workspace uses `ephemeral={true}` — chats are not persisted as threads. A "Chat History" feature requires at least ephemeral chats to be written to `workspace_chats` rows (or a new non-ephemeral mode). This is a deliberate architectural decision that affects the ephemeral chat design.

**Required frontend work:**

4. **Sidebar PERSONAL section:**
   ```
   PERSONAL
   Bookmarks
   Chat History
   ```

5. **Bookmarks Page** (`/bookmarks`):
   - Tabs: All / Answers / Documents
   - Each bookmark shows title, type, date, source
   - Click → open doc or scroll to chat answer
   - Remove bookmark button

6. **Chat History Page** (`/chat-history`):
   - Group by Today / Yesterday / Previous 7 Days / Previous 30 Days / Older
   - Search across chat history
   - Open / Rename / Delete (delete with confirmation)

**Files likely affected (new + modified):**
- `server/prisma/schema.prisma` — new `user_bookmarks` model
- `server/endpoints/userBookmarks.js` — new CRUD endpoints
- `server/endpoints/userChats.js` — new chat history aggregation endpoint
- `frontend/src/pages/Bookmarks/index.jsx` — new page
- `frontend/src/pages/ChatHistory/index.jsx` — new page
- `frontend/src/components/Sidebar/index.jsx` — add PERSONAL section items
- `frontend/src/main.jsx` — add routes
- `frontend/src/utils/paths.js` — add path helpers

**Risk:** Enabling chat persistence for the global workspace changes the ephemeral design. May conflict with the reset-on-refresh behavior. The simplest safe starting point is to store bookmarks of AI answers (capture the message text + sources) without persisting full chat history, and defer full chat history until the ephemeral-vs-persistent tradeoff is resolved.

### Phase 5 — Circular Supersession + Current Instruction Chain (Complete)

Track circular/instruction versioning with admin-verified supersession relationships. Staff see CURRENT/SUPERSEDED badges, clickable supersession links, and an expandable instruction chain. **Zero AI inference** — relationships are admin-set structured metadata.

#### Data Model

Stored in the existing `workspace_documents.metadata` JSON blob (3 new fields, backwards-compatible):

| Field | Type | Default | Set by |
|---|---|---|---|
| `supersedesDocId` | `string \| null` (UUID) | `null` | Admin (document selector) |
| `effectiveDate` | `string \| null` (ISO) | `null` | Admin (date input) |
| `verifiedCurrent` | `boolean` | `false` | Admin (checkbox) |

Derived (computed on read, never stored):

| Field | Computation |
|---|---|
| `supersededByDocIds` | Reverse lookup of all docs where `supersedesDocId` matches this doc |
| `isSuperseded` | `supersededByDocIds.length > 0` |
| `displayStatus` | `"SUPERSEDED"` if `isSuperseded`; `"CURRENT"` if `verifiedCurrent && !isSuperseded`; `null` otherwise |

**Graph truth wins** — a doc with `verifiedCurrent=true` but linked as superseded by another doc displays SUPERSEDED, not CURRENT.

#### Key Design Decisions

- **Stable identity**: `supersedesDocId` stores the doc's UUID v4 (`docId`), not `documentNumber`. This prevents typos, survives metadata edits, and enables the searchable document selector in the admin UI.
- **One canonical direction**: Store `supersedesDocId` only. Derive `supersededBy` from the document graph. No independent `status` field — `displayStatus` is derived.
- **Circulars only**: Supersession UI (badges, links, chain) only appears for `documentType === "circular"`. `effectiveDate` applies to all types.
- **No RAG changes**: Supersession metadata does not influence retrieval yet (future phase).
- **Validation**: Backend validates that `supersedesDocId` target exists, is not self, is a circular, and does not create a cycle.

#### Focus Navigation

Clicking a supersession link navigates to `/documents/circular?focus=<uuid>`. The page resets filters to ensure the target is visible, scrolls it into view (smooth, center), and applies a blue ring highlight for ~2 seconds.

#### Instruction Chain

Expandable per-document section (local state, not persisted). Renders a vertical timeline from oldest to newest. Chain items are clickable (same focus navigation). Ambiguous chains (multiple successors) show a warning instead of a misleading linear chain. Cycle-safe via visited set.

#### Files Modified

| File | Changes |
|---|---|
| `server/models/documents.js` | `_libraryMetadataKeys` +3 fields; `libraryMetadata()` return +3 fields; `addDocuments()` destructure discards new fields |
| `server/endpoints/workspaceDocuments.js` | GET list: reverse lookup map, derived fields, `statuses` envelope. PATCH metadata: accepts 3 new fields, validates supersedesDocId (exists, not self, type check, cycle detection) |
| `frontend/src/components/knowledge/KnowledgeFilters.jsx` | Status filter dropdown (Current/Superseded), only when docs have status |
| `frontend/src/pages/KnowledgeLibrary/index.jsx` | `useSearchParams` for `?focus=`; status filter in pipeline; chainMap computation; focus scroll/highlight; `notFoundFocus` message |
| `frontend/src/components/knowledge/DocumentRow.jsx` | Status badges (CURRENT green, SUPERSEDED amber); supersession clickable links; effective date; Instruction History expand/collapse |
| `frontend/src/components/knowledge/InstructionChain.jsx` | **New** — vertical timeline chain visualization, ambiguous chain warning, clickable items |
| `frontend/src/pages/GeneralSettings/Documents/index.jsx` | EditMetadataModal: `CircularSearchPicker` (searchable dropdown), `SelectedCircular` display, Verified Current checkbox, Effective Date input, derived "Superseded By" read-only display |
| `frontend/src/locales/en/common.js` | 10 new `knowledge.*` keys |
| `frontend/src/components/Sidebar/index.jsx` | Added "Documents" button (bottom section) linking to `/settings/documents` |

#### Verification

- Lint: `cd frontend && yarn lint:check` + `cd server && npx eslint .` — both clean
- Tests: `npx jest --testPathPattern='TextSplitter/index.test'` — 30/30 passed
- Build: `cd frontend && vite build` — success

#### Test Scenario (manual)

Create 3 circulars: A (CO/42/2024), B (CO/18/2025), C (CO/31/2026).
1. Set B.supersedesDocId = A
2. Set C.supersedesDocId = B, C.verifiedCurrent = true
3. Expected: A → SUPERSEDED, "Superseded by: B"; B → SUPERSEDED, "Supersedes: A", "Superseded by: C"; C → CURRENT, "Supersedes: B"
4. Chain: A → B → C (expand on any doc)
5. Click any link → focus navigation to target
6. Self-reference and cycle: backend rejects with 400

---

### Phase 6A — Supersession Context Delivery Fix (Complete)

Fixed a RAG pipeline bug where `contextTexts` (the text actually sent to the LLM) was silently empty/undefined even when `sources[]` was populated correctly.

**Root cause:** `server/utils/chats/stream.js:274` rebuilt `contextTexts` from `sources.map((s) => s.text)` — this failed when:
- `s.text` was `undefined` (curateSources omits falsy text: `...(text ? { text } : {})`)
- pinned/parsed docs had `.text` truncated to 1000 chars while full `pageContent` existed separately
- `contextTexts` had entries but all were falsy — the empty-context guard at line 278 only checked `.length === 0`, not all-whitespace/undefined

**Files modified:**
- `server/utils/chats/stream.js` — two changes:
  1. `contextTexts = sources.map((s) => s.pageContent || s.text || "")` — prefers full `pageContent` for pinned/parsed, guards against undefined
  2. Empty-context guard extended: `contextTexts.length === 0 \|\| contextTexts.every((t) => !t \|\| !t.trim())`

**Diagnosis method:** Added `[RAG-DIAG]` logging before the LLM call to dump per-source `docId`, `displayStatus`, and `textLen`. Logs revealed context WAS being pushed to sources but `contextTexts` could silently lose entries (confirmed in production). Logging removed after fix was validated.

**How to verify:** Ask a question answerable by a known document. The LLM should now answer correctly rather than saying "I don't have enough information." Check no `[RAG-DIAG]` log lines appear (logging removed).

### Phase 6B — DeepSeek V4 Flash + Timeout Tuning (Complete)

Switched the LLM from `openrouter/free` (a free meta-router returning garbled moderation/safety responses like "User Safety: safe") to `deepseek/deepseek-v4-flash`. Bumped timeout from 3s to 120s.

**Root cause:** The free OpenRouter meta-router (`openrouter/free`) picked weak/unreliable free models that returned nonsensical safety-filter text instead of answering. The 3-second timeout was also too short for real LLM inference.

**Files modified:**
- `server/.env` — `OPENROUTER_MODEL_PREF='openrouter/free'` → `'deepseek/deepseek-v4-flash'`, `OPENROUTER_TIMEOUT_MS='3000'` → `'120000'`

**Verification:** After the change, "SBI founded year" correctly returned "SBI was founded in 2020" from the CURRENT document (3.pdf), citing supersession chain correctly.

### Phase 7A — Multi-Source Context Assembly (Complete)

Rebalances retrieved RAG context by evidence role to prevent any single document type from overwhelming the LLM prompt. Semantic similarity remains the primary ranking signal; this is a pure in-memory middleware that reorders already-retrieved sources.

**New files:**
- `server/utils/chats/multiSourceAssembler.js` — pure `assembleMultiSourceContext()` + role map + `enrichDocumentTypes()` + feature flag reader
- `server/__tests__/utils/chats/multiSourceAssembler.test.js` — 21 pure-function unit tests

**Modified files:**
- `server/utils/chats/stream.js:1-18` — import assembler + enrichment + typeLabel
- `server/utils/chats/stream.js:272-280` — insert assembler call between supersession resolver and contextTexts rebuild
- `server/utils/chats/stream.js:337-354` — add `(Circular)` type label to numbered source list
- `server/models/systemSettings.js` — add `multi_source_assembler` to supportedFields/publicFields/validations + getFeatureFlags (default ON)

**Role map (evidence-role abstraction):**

| Role | Document Types |
|---|---|
| Policy | Circulars |
| Procedure | SOPs |
| Operations | CBS Manuals |
| Artifact | Forms |
| Supporting | Other / unknown |

**Algorithm:**
1. Partition: protected (pinned/parsed, no score) vs balanceable (vector search + expanded, has score)
2. Classify balanceable sources by evidence role via `source.documentType ?? supersession?.documentType`
3. Dynamic per-role cap: `ceil(budget / numActiveRoles)` — auto-handles single-role (no-op)
4. Iterate roles in reverse priority order (minorities first): allocate `min(roleCount, perRoleCap)` per role
5. Fill remaining budget with highest-scored leftovers regardless of role
6. Return `[...protected, ...allocated]`. Any error → return original sources (never fail the chat)

**Configuration:**
- `multi_source_assembler` system_settings flag (default `"enabled"`). Disable via API.
- When disabled, assembler skipped entirely — exact current retrieval ordering preserved.

**Performance:** O(n log n) sort, zero extra vector searches, zero extra LLM calls. docType enrichment no-op when resolver already set `supersession.documentType` (common path).

**Tests:** 21 assembler tests (all passing) + 397 total tests across 44 suites — zero regressions. ESLint clean.

**Key insight:** `documentType` is NOT on LanceDB vector chunks (stripped by the vector-leak guard before embedding at `documents.js:172-181`). The assembler reads it from `source.supersession.documentType` (set by the resolver) or does a lazy `Document.forWorkspace` lookup.

---

## Verification commands

```bash
# Frontend
cd frontend && yarn lint:check   # eslint src/
cd frontend && yarn build         # production build

# Server
cd server && npx eslint .

# RAG tests (TextSplitter, 30 tests)
cd /repo/root && npx jest --testPathPattern='TextSplitter/index.test'

# Assembler tests (21 tests)
cd /repo/root && npx jest --testPathPattern='multiSourceAssembler'

# Full frontend + server lint
cd /repo/root && yarn lint:ci     # runs lint:check on all 3 services

# Production build
cd /repo/root && yarn prod:frontend
```
