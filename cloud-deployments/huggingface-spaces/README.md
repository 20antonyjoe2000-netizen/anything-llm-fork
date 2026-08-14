---
title: AnythingLLM
emoji: 🧠
colorFrom: indigo
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# AnythingLLM on Hugging Face Spaces

This fork runs on HF Spaces via the **root `Dockerfile`** (HF auto-detects a root
`Dockerfile`). It builds the fork from source, including the custom PDF pipeline
(`poppler-utils` + `tesseract-ocr`), section-heading-aware chunking, the
multi-source context assembler, and OpenRouter BGE-M3 embedding.

> The old `cloud-deployments/huggingface-spaces/Dockerfile` pulled
> `mintplexlabs/anythingllm:render` (stock upstream) and dropped all fork
> customizations. It has been replaced with a doc pointer — do not use the
> upstream image.

## Deploy

1. **Create a Space** at https://huggingface.co/spaces — SDK **Docker**, blank template.
   (The `sdk: docker` + `app_port: 7860` are also in the root README YAML block.)
2. **Push this repo** to the Space's `main` branch. HF builds the root Dockerfile.
3. **Attach persistent storage**: Space → Settings → Storage → add a Storage Bucket
   (lowest tier is fine). This mounts `/data`, where the DB, documents, vector
   cache and LanceDB tables live (`/data/storage`).
4. **Set secrets/variables** (Space → Settings → Variables and secrets):

   | Variable | Value | Notes |
   |---|---|---|
   | `OPENROUTER_API_KEY` | *(secret)* your OpenRouter key | LLM + embedding |
   | `LLM_PROVIDER` | `openrouter` | |
   | `OPENROUTER_MODEL_PREF` | `deepseek/deepseek-v4-flash` | LLM |
   | `OPENROUTER_TIMEOUT_MS` | `120000` | |
   | `EMBEDDING_ENGINE` | `openrouter` | |
   | `EMBEDDING_MODEL_PREF` | `baai/bge-m3` | |
   | `VECTOR_DB` | `lancedb` | |
   | `JWT_SECRET` | *(secret)* random string 20+ chars | |
   | `DISABLE_TELEMETRY` | `true` | optional |

5. **Wait for build + boot**, then open the Space. Health check hits `/api/ping`.

## What happens at runtime

`cloud-deployments/huggingface-spaces/docker-entrypoint.sh`:

- `mkdir -p /data/storage` and symlinks `/app/server/storage → /data/storage`
  (the Prisma SQLite path is hardcoded to `../storage`, so the DB persists there).
- Creates `/app/collector/hotdir` + `outputs` (dockerignored staging dirs).
- Runs `prisma generate` + `prisma migrate deploy`, then boots the server
  (port 7860) and the collector (internal port 8888) in one container.

## Notes / limits

- **Free tier sleeps** when idle → cold start delay. Uploads/embeddings/LLM are
  remote (OpenRouter), so no large local model download; only Tesseract OCR runs
  on CPU (heavy for big scanned PDFs, but works).
- **Web scraping** (Chromium/Puppeteer) may need `--no-sandbox` (`PUPPETEER_ARGS`)
  because HF can't grant `SYS_ADMIN`; not used by the core RAG flow.
- Change embedding engine/model only through the UI so the vector store reset
  hook runs (see the repo AGENTS.md gotchas).
