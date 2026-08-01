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
