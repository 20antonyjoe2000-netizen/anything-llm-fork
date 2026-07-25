const fs = require("fs");
const path = require("path");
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
        const items = docs.map((doc) => {
          const metadata = safeJsonParse(doc.metadata, {}) || {};
          const originalRel = metadata.originalFilePath || null;
          const hasOriginal = !!(
            originalRel &&
            fs.existsSync(path.resolve(storageRoot, originalRel)) &&
            isWithin(storageRoot, path.resolve(storageRoot, originalRel))
          );
          const ext = path.extname(doc.filename || "").replace(/^\./, "");
          return {
            docId: doc.docId,
            title: metadata.title || doc.filename || "Untitled",
            filename: doc.filename,
            extension: ext,
            wordCount: metadata.wordCount || 0,
            tokenCountEstimate: metadata.token_count_estimate || 0,
            hasOriginal,
            originalSize: hasOriginal
              ? fs.statSync(path.resolve(storageRoot, originalRel)).size
              : null,
            pinned: !!doc.pinned,
            createdAt: doc.createdAt,
          };
        });
        return response.status(200).json({ documents: items });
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

        const displayFilename =
          (metadata.title || "document") + (path.extname(absPath) || "");
        response.setHeader("Content-Type", "application/octet-stream");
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
}

module.exports = { workspaceDocumentsEndpoints };
