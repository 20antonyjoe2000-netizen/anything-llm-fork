# Hugging Face Spaces deployment for AnythingLLM (this fork)
#
# This file documents the recommended HF Spaces workflow. The actual image is
# built by the Dockerfile at the REPOSITORY ROOT (HF Spaces auto-detects a root
# `Dockerfile`), which builds this fork from source — including the custom PDF
# pipeline (poppler-utils + tesseract-ocr), section-heading-aware chunking, and
# OpenRouter BGE-M3 embedding. Do NOT use the old `FROM mintplexlabs/anythingllm:render`
# wrapper; that image is stock upstream and drops all fork customizations.
#
# How to use:
# 1. Push this repo (or a fork) to a Space created with SDK "Docker" (blank template).
#    HF will build the root Dockerfile and run it as UID 1000 on a single port.
# 2. Add a persistent Storage Bucket (Space Settings -> Storage) so /data persists.
# 3. Set the secrets/variables listed in README.md at the repo root.
#
# The container runs the server (frontend + API + WebSocket) on SERVER_PORT=7860
# and the collector internally on 8888. Storage lives at /data/storage.
