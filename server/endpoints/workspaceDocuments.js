const fs = require("fs");
const path = require("path");
const mime = require("mime");
const { validatedRequest } = require("../utils/middleware/validatedRequest");
const {
  flexUserRoleValid,
  ROLES,
} = require("../utils/middleware/multiUserProtected");
const { validWorkspaceSlug } = require("../utils/middleware/validWorkspace");
const { Document } = require("../models/documents");
const { safeJsonParse } = require("../utils/http");
const { isWithin, normalizePath } = require("../utils/files");

/**
 * The storage root that contains `original-documents/`. Used both to
 * resolve preserved original file paths and as the outer boundary for
 * the `isWithin` security check so a tampered `originalFilePath` cannot
 * escape the storage tree.
 */
const storageRoot =
  process.env.NODE_ENV === "development"
    ? path.resolve(__dirname, "../storage")
    : path.resolve(process.env.STORAGE_DIR);

const SUGGEST_DOC_TYPES = ["circular", "sop", "cbs_manual", "form", "other"];

/**
 * Write the merged library metadata back to the collector-written on-disk JSON.
 * The JSON is the single source of truth that `Document.addDocuments` rebuilds
 * DB rows from on (re-)ingest, so supersession fields must live there too or
 * they silently vanish on delete + re-add. Reads the JSON, merges the allowed
 * keys, and writes it back in place (preserving all other keys).
 */
async function persistMetadataToJson(doc) {
  const { documentsPath } = require("../utils/files");
  if (!doc?.docpath) return;
  const absPath = path.resolve(documentsPath, normalizePath(doc.docpath));
  if (!isWithin(documentsPath, absPath) || !fs.existsSync(absPath)) return;
  try {
    const data = JSON.parse(fs.readFileSync(absPath, "utf8"));
    const currentMeta = safeJsonParse(doc.metadata, {}) || {};
    const ALLOWED = [
      "documentType",
      "department",
      "documentNumber",
      "issueDate",
      "supersedesDocId",
      "effectiveDate",
      "verifiedCurrent",
    ];
    for (const key of ALLOWED) data[key] = currentMeta[key];
    fs.writeFileSync(absPath, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error(
      "[workspaceDocuments] persistMetadataToJson error:",
      e.message
    );
  }
}

/**
 * Pull the first `maxPages` pages of extracted text and truncate to `maxChars`.
 * Pages are joined with \f by the collector, so split on that separator.
 */
function extractFirstPages(pageContent = "", maxPages = 3, maxChars = 6000) {
  const pages = String(pageContent).split("\f");
  const text = pages.slice(0, maxPages).join("\n\n").trim();
  if (text.length <= maxChars) return text;
  return text.slice(0, maxChars);
}

/** Strip reasoning blocks (DeepSeek/OpenRouter `include_reasoning`) from a response. */
function stripReasoning(text = "") {
  return String(text)
    .replace(/<\/?think>[\s\S]*?/g, "")
    .replace(/<thinking>[\s\S]*?<\/thinking>/g, "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
}

/** Extract the first balanced JSON object from an arbitrary string. */
function extractJSON(text = "") {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function normalizeSuggested(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

/**
 * Ask the configured LLM to classify the document from its first pages.
 * Returns a suggestion object, or throws so the caller can fall back to regex.
 */
async function suggestWithLLM(text = "") {
  const { getLLMProvider } = require("../utils/helpers");
  const llm = getLLMProvider();
  const systemPrompt =
    "You are a banking document classifier. Extract metadata from the given text. " +
    `Allowed documentType values are exactly one of: ${SUGGEST_DOC_TYPES.join(", ")}. ` +
    '"circular" is a bank circular/instruction letter, "sop" a standard operating procedure, ' +
    '"cbs_manual" a CBS/core banking manual, "form" a blank application form, "other" anything else. ' +
    'Reply with ONLY a JSON object of shape {"documentType":"...","department":"...","documentNumber":"...","issueDate":"YYYY-MM-DD"}. ' +
    'No markdown, no prose, no reasoning. Use "other" and empty strings when a field cannot be determined.';

  const withTimeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("LLM suggest-metadata timed out")), 20000)
  );
  const completion = llm
    .getChatCompletion(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: text },
      ],
      { temperature: 0 }
    )
    .then(({ textResponse }) => textResponse);

  const raw = await Promise.race([completion, withTimeout]);
  const parsed = extractJSON(stripReasoning(raw));
  if (!parsed) throw new Error("LLM returned no parseable JSON");

  const documentType = SUGGEST_DOC_TYPES.includes(parsed.documentType)
    ? parsed.documentType
    : "other";
  return {
    documentType,
    department: normalizeSuggested(parsed.department),
    documentNumber: normalizeSuggested(parsed.documentNumber),
    issueDate: normalizeSuggested(parsed.issueDate),
    source: "llm",
  };
}

/** Fallback heuristic extraction — best-effort, deterministic, no network. */
function regexSuggest(text = "") {
  const result = {
    documentType: "other",
    department: "",
    documentNumber: "",
    issueDate: "",
    source: "regex",
  };

  const docNumMatch = String(text).match(
    /(?:circular\s*(?:no\.?\s*)?|ref(?:erence)?\.?\s*(?:no\.?\s*)?|reg\.?\s*no\.?\s*)?([A-Z]{1,5}(?:\/[A-Z]{0,5}){0,3}\/\d{1,6}\/\d{4})/i
  );
  if (docNumMatch) {
    result.documentNumber = docNumMatch[1];
    if (result.documentType === "other") result.documentType = "circular";
  }

  if (/account\s+opening\s+form|account-opening-form/i.test(text))
    result.documentType = "form";
  else if (/standard\s+operating\s+procedure|\bsop\b/i.test(text))
    result.documentType = "sop";
  else if (/cbs\s+manual|cbs-manual|core\s+banking/i.test(text))
    result.documentType = "cbs_manual";

  const dateMatches =
    String(text).match(
      /\b(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{2,4})\b/
    ) ||
    String(text).match(
      /\b(\d{1,2}(?:st|nd|rd|th)?)\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*[,.]?\s+(\d{4})\b/i
    ) ||
    String(text).match(
      /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})\s*[,.]?\s+(\d{4})\b/i
    );
  if (dateMatches) {
    const [, a, b, c] = dateMatches;
    const hasMonthWord = /[a-z]/i.test(a);
    const hasYearWord = /[a-z]/i.test(c);
    if (hasMonthWord) {
      const year = c;
      const day = String(b).replace(/[^\d]/g, "");
      const month = monthToNum(a);
      if (month && day && year)
        result.issueDate = `${year}-${String(month).padStart(2, "0")}-${String(
          day
        ).padStart(2, "0")}`;
    } else if (hasYearWord) {
      const year = c;
      const day = String(a).replace(/[^\d]/g, "");
      const month = monthToNum(b);
      if (month && day && year)
        result.issueDate = `${year}-${String(month).padStart(2, "0")}-${String(
          day
        ).padStart(2, "0")}`;
    } else {
      const [d, m, y] = [a, b, c].map((n) => String(n).replace(/[^\d]/g, ""));
      const year = y.length === 2 ? `20${y}` : y;
      const iso = `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(
        2,
        "0"
      )}`;
      const valid = !Number.isNaN(new Date(iso).getTime());
      if (valid) result.issueDate = iso;
    }
  }

  const DEPARTMENT_RULES = [
    [/(retail\s*banking|retail\s*loan)/i, "Retail Banking"],
    [/(corporate\s*banking|wholesale)/i, "Corporate Banking"],
    [/(treasury|investment\s*banking)/i, "Treasury"],
    [/(credit|risk\s*management|risk\s*policy)/i, "Credit / Risk"],
    [/(compliance|legal\s*and\s*regulatory)/i, "Compliance"],
    [/(human\s*resources|\bhr\b|manpower)/i, "HR"],
    [/(operations|banking\s*operations)/i, "Banking Operations"],
    [/(deposits|savings\s*bank|current\s*account)/i, "Deposits"],
    [/(loans?\s*and\s*advances|\bcredit\b|jewel\s*loan)/i, "Loans & Advances"],
    [/(forex|foreign\s*exchange)/i, "Forex"],
    [
      /(information\s*technology|digital\s*banking|it\s+department)/i,
      "IT / Digital",
    ],
  ];
  for (const [regex, dept] of DEPARTMENT_RULES) {
    if (regex.test(text)) {
      result.department = dept;
      break;
    }
  }

  return result;
}

function monthToNum(month) {
  const map = {
    jan: 1,
    feb: 2,
    mar: 3,
    apr: 4,
    may: 5,
    jun: 6,
    jul: 7,
    aug: 8,
    sep: 9,
    oct: 10,
    nov: 11,
    dec: 12,
  };
  const key = String(month).toLowerCase().slice(0, 3);
  return map[key] || null;
}

/**
 * Endpoints for listing and downloading the original uploaded files
 * associated with workspace documents. Authored separately from
 * `agentFileServer.js` because the authorization model is different:
 * access is gated by workspace membership (via `validWorkspaceSlug`),
 * not by ownership of a chat output that produced the file.
 */
function workspaceDocumentsEndpoints(app) {
  if (!app) return;

  /**
   * List all documents pinned to the workspace with metadata required
   * to render the documents sidebar and download buttons.
   */
  app.get(
    "/workspace/:slug/documents",
    [validatedRequest, flexUserRoleValid([ROLES.all]), validWorkspaceSlug],
    async (request, response) => {
      try {
        const workspace = response.locals.workspace;
        const docs = await Document.forWorkspace(workspace.id);
        const docById = {};
        for (const doc of docs) docById[doc.docId] = doc;

        // Build reverse lookup map: targetDocId → [docIds that supersede it]
        const supersededByMap = {};
        for (const doc of docs) {
          const meta = safeJsonParse(doc.metadata, {}) || {};
          const target = meta.supersedesDocId;
          if (target && docById[target]) {
            if (!supersededByMap[target]) supersededByMap[target] = [];
            supersededByMap[target].push(doc.docId);
          }
        }

        const items = docs.map((doc) => {
          const metadata = safeJsonParse(doc.metadata, {}) || {};
          const originalRel = metadata.originalFilePath || null;
          const hasOriginal = !!(
            originalRel &&
            fs.existsSync(path.resolve(storageRoot, originalRel)) &&
            isWithin(storageRoot, path.resolve(storageRoot, originalRel))
          );
          const ext = path.extname(doc.filename || "").replace(/^\./, "");
          const libMeta = Document.libraryMetadata(doc);
          const supersededByDocIds = supersededByMap[doc.docId] || [];
          const isSuperseded = supersededByDocIds.length > 0;
          const displayStatus = isSuperseded
            ? "SUPERSEDED"
            : libMeta.verifiedCurrent
              ? "CURRENT"
              : null;
          return {
            docId: doc.docId,
            title: metadata.title || doc.filename || "Untitled",
            filename: doc.filename,
            docpath: doc.docpath,
            extension: ext,
            wordCount: metadata.wordCount || 0,
            tokenCountEstimate: metadata.token_count_estimate || 0,
            hasOriginal,
            originalSize: hasOriginal
              ? fs.statSync(path.resolve(storageRoot, originalRel)).size
              : null,
            pinned: !!doc.pinned,
            createdAt: doc.createdAt,
            documentType: libMeta.documentType,
            department: libMeta.department,
            documentNumber: libMeta.documentNumber,
            issueDate: libMeta.issueDate,
            supersedesDocId: libMeta.supersedesDocId,
            effectiveDate: libMeta.effectiveDate,
            verifiedCurrent: libMeta.verifiedCurrent,
            supersededByDocIds,
            isSuperseded,
            displayStatus,
          };
        });

        const statuses = items.some((d) => d.displayStatus)
          ? ["CURRENT", "SUPERSEDED"]
          : [];

        return response.status(200).json({ documents: items, statuses });
      } catch (e) {
        console.error(e.message, e);
        return response.sendStatus(500).end();
      }
    }
  );

  /**
   * Stream the original uploaded file for a workspace document.
   * Authorization: the requesting user must have access to the workspace
   * that owns the document (enforced by `validWorkspaceSlug`).
   */
  app.get(
    "/workspace/:slug/documents/:docId/download",
    [validatedRequest, flexUserRoleValid([ROLES.all]), validWorkspaceSlug],
    async (request, response) => {
      try {
        const workspace = response.locals.workspace;
        const { docId } = request.params;
        if (!docId) {
          return response.status(400).json({ error: "docId is required" });
        }

        const doc = await Document.get({
          docId: String(docId),
          workspaceId: workspace.id,
        });
        if (!doc) {
          return response.status(404).json({ error: "Document not found" });
        }

        const metadata = safeJsonParse(doc.metadata, {}) || {};
        const originalRel = metadata.originalFilePath || null;
        if (!originalRel) {
          return response.status(404).json({
            error: "Original file is not available for this document",
          });
        }

        const absPath = path.resolve(storageRoot, normalizePath(originalRel));
        if (!isWithin(storageRoot, absPath) || !fs.existsSync(absPath)) {
          return response.status(404).json({
            error: "Original file is not available for this document",
          });
        }

        const ext = path.extname(absPath) || "";
        let displayFilename = metadata.title || "document";
        if (ext && !displayFilename.toLowerCase().endsWith(ext.toLowerCase())) {
          displayFilename += ext;
        }
        response.setHeader(
          "Content-Type",
          mime.getType(ext) || "application/octet-stream"
        );
        response.setHeader(
          "Content-Disposition",
          `attachment; filename="${displayFilename.replace(/[^\w.-]/g, "_")}"`
        );
        response.setHeader("Content-Length", fs.statSync(absPath).size);
        fs.createReadStream(absPath).pipe(response);
        return;
      } catch (e) {
        console.error("[workspaceDocuments] download error:", e.message, e);
        return response.status(500).json({ error: "Failed to download file" });
      }
    }
  );
  /**
   * Suggest library metadata (documentType, department, documentNumber, issueDate)
   * for a document by analyzing the first few pages of extracted text.
   * Uses the configured LLM to classify; falls back to regex heuristics when the
   * LLM is unavailable, times out, or returns unusable output.
   * Results are suggestions only — the caller verifies and saves via PATCH metadata.
   */
  app.post(
    "/workspace/:slug/documents/:docId/suggest-metadata",
    [
      validatedRequest,
      flexUserRoleValid([ROLES.admin, ROLES.manager]),
      validWorkspaceSlug,
    ],
    async (request, response) => {
      try {
        const workspace = response.locals.workspace;
        const { docId } = request.params;
        if (!docId)
          return response.status(400).json({ error: "docId is required" });

        const doc = await Document.get({
          docId: String(docId),
          workspaceId: workspace.id,
        });
        if (!doc)
          return response.status(404).json({ error: "Document not found" });

        const { fileData } = require("../utils/files");
        const data = await fileData(doc.docpath);
        const pageContent = (data && data.pageContent) || "";
        if (!pageContent.trim())
          return response.status(200).json({
            documentType: "other",
            department: "",
            documentNumber: "",
            issueDate: "",
            source: "none",
          });

        const text = extractFirstPages(pageContent, 3, 6000);
        let suggestion = null;
        const { SystemSettings } = require("../models/systemSettings");
        const llmEnabled = await SystemSettings.getValueOrFallback(
          { label: "metadata_suggest_llm" },
          "enabled"
        );
        // LLM classification ships document text to a third-party provider, so
        // it is gated by an explicit setting (default ON for admin/manager) and
        // the endpoint is admin/manager only. Regex fallback always runs.
        if (llmEnabled !== "disabled") {
          try {
            suggestion = await suggestWithLLM(text);
          } catch (e) {
            console.error(
              "[workspaceDocuments] suggest-metadata LLM failed, using regex:",
              e.message
            );
          }
        }
        const result = suggestion || regexSuggest(text);
        return response.status(200).json(result);
      } catch (e) {
        console.error(
          "[workspaceDocuments] suggest-metadata error:",
          e.message,
          e
        );
        return response
          .status(500)
          .json({ error: "Failed to suggest metadata" });
      }
    }
  );

  /**
   * Update library metadata for a single workspace document.
   * Only whitelisted fields (documentType, department, documentNumber, issueDate)
   * are accepted. Merged into existing metadata — does NOT touch vector records.
   * Admin/manager only.
   */
  app.patch(
    "/workspace/:slug/documents/:docId/metadata",
    [
      validatedRequest,
      flexUserRoleValid([ROLES.admin, ROLES.manager]),
      validWorkspaceSlug,
    ],
    async (request, response) => {
      try {
        const workspace = response.locals.workspace;
        const { docId } = request.params;
        if (!docId)
          return response.status(400).json({ error: "docId is required" });

        const doc = await Document.get({
          docId: String(docId),
          workspaceId: workspace.id,
        });
        if (!doc)
          return response.status(404).json({ error: "Document not found" });

        const currentMeta = safeJsonParse(doc.metadata, {}) || {};
        const VALID_TYPES = ["circular", "sop", "cbs_manual", "form", "other"];
        const ALLOWED = [
          "documentType",
          "department",
          "documentNumber",
          "issueDate",
          "supersedesDocId",
          "effectiveDate",
          "verifiedCurrent",
        ];
        const incoming = request.body || {};

        // Validate supersedesDocId before merging
        if (incoming.supersedesDocId !== undefined) {
          if (incoming.supersedesDocId !== null) {
            if (incoming.supersedesDocId === doc.docId) {
              return response
                .status(400)
                .json({ error: "A document cannot supersede itself" });
            }

            const targetDoc = await Document.get({
              docId: String(incoming.supersedesDocId),
              workspaceId: workspace.id,
            });
            if (!targetDoc) {
              return response
                .status(400)
                .json({ error: "Target document not found" });
            }

            const targetMeta = safeJsonParse(targetDoc.metadata, {}) || {};
            const currentDocType =
              incoming.documentType || currentMeta.documentType || "other";
            const targetDocType = targetMeta.documentType || "other";
            if (currentDocType !== "circular" || targetDocType !== "circular") {
              return response.status(400).json({
                error: "Supersession is only supported for circulars",
              });
            }

            // Cycle detection: walk forward from target along supersedesDocId
            let walkerId = incoming.supersedesDocId;
            const visited = new Set();
            let cycleFound = false;
            while (walkerId) {
              if (walkerId === doc.docId) {
                cycleFound = true;
                break;
              }
              if (visited.has(walkerId)) break; // existing corruption guard
              visited.add(walkerId);
              const next = await Document.get({
                docId: walkerId,
                workspaceId: workspace.id,
              });
              const nextMeta = safeJsonParse(next?.metadata, {}) || {};
              walkerId = nextMeta.supersedesDocId || null;
            }
            if (cycleFound) {
              return response.status(400).json({
                error: "This would create a circular supersession chain",
              });
            }
          }
        }

        for (const key of ALLOWED) {
          if (incoming[key] === undefined) continue;
          if (key === "documentType" && !VALID_TYPES.includes(incoming[key]))
            continue;
          if (key === "verifiedCurrent" && incoming[key] !== true) {
            currentMeta[key] = false;
            continue;
          }
          currentMeta[key] = incoming[key];
        }

        const prisma = require("../utils/prisma");
        await prisma.workspace_documents.update({
          where: { id: doc.id },
          data: { metadata: JSON.stringify(currentMeta) },
        });

        // Persist to the on-disk JSON so supersession/library metadata survives
        // delete + re-add re-ingest (JSON is the source addDocuments rebuilds from).
        await persistMetadataToJson({
          docpath: doc.docpath,
          metadata: JSON.stringify(currentMeta),
        });

        return response.status(200).json({
          success: true,
          metadata: {
            documentType: currentMeta.documentType || "other",
            department: currentMeta.department || null,
            documentNumber: currentMeta.documentNumber || null,
            issueDate: currentMeta.issueDate || null,
            supersedesDocId: currentMeta.supersedesDocId || null,
            effectiveDate: currentMeta.effectiveDate || null,
            verifiedCurrent: currentMeta.verifiedCurrent === true,
          },
        });
      } catch (e) {
        console.error(
          "[workspaceDocuments] metadata update error:",
          e.message,
          e
        );
        return response
          .status(500)
          .json({ error: "Failed to update metadata" });
      }
    }
  );

  /**
   * Bulk update library metadata for multiple documents in a workspace.
   * Accepts a list of docIds and allowed fields (documentType, department).
   * Does NOT accept documentNumber or issueDate for bulk operations.
   * Admin/manager only.
   */
  app.patch(
    "/workspace/:slug/documents/bulk-metadata",
    [
      validatedRequest,
      flexUserRoleValid([ROLES.admin, ROLES.manager]),
      validWorkspaceSlug,
    ],
    async (request, response) => {
      try {
        const workspace = response.locals.workspace;
        const { docIds = [], documentType, department } = request.body || {};
        if (!Array.isArray(docIds) || docIds.length === 0)
          return response
            .status(400)
            .json({ error: "docIds array is required" });

        const VALID_TYPES = ["circular", "sop", "cbs_manual", "form", "other"];
        if (documentType !== undefined && !VALID_TYPES.includes(documentType))
          return response
            .status(400)
            .json({ error: `Invalid documentType: ${documentType}` });

        const docs = await Document.where({
          docId: { in: docIds },
          workspaceId: workspace.id,
        });
        if (docs.length === 0)
          return response
            .status(404)
            .json({ error: "No matching documents found" });

        const prisma = require("../utils/prisma");
        let updated = 0;

        for (const doc of docs) {
          const currentMeta = safeJsonParse(doc.metadata, {}) || {};
          if (documentType !== undefined)
            currentMeta.documentType = documentType;
          if (department !== undefined) currentMeta.department = department;

          await prisma.workspace_documents.update({
            where: { id: doc.id },
            data: { metadata: JSON.stringify(currentMeta) },
          });
          await persistMetadataToJson({
            docpath: doc.docpath,
            metadata: JSON.stringify(currentMeta),
          });
          updated++;
        }

        return response.status(200).json({ success: true, updated });
      } catch (e) {
        console.error(
          "[workspaceDocuments] bulk metadata update error:",
          e.message,
          e
        );
        return response
          .status(500)
          .json({ error: "Failed to bulk update metadata" });
      }
    }
  );
}

module.exports = { workspaceDocumentsEndpoints };
