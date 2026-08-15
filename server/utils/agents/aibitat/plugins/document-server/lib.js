const fs = require("fs");
const path = require("path");
const { Document } = require("../../../../../models/documents");
const { Workspace } = require("../../../../../models/workspace");
const { safeJsonParse } = require("../../../../http");

/**
 * Storage root that contains `original-documents/`. Resolved the same way
 * the collector does so paths written by the collector remain valid here.
 */
const storageRoot =
  process.env.NODE_ENV === "development"
    ? path.resolve(__dirname, "../../../../../storage")
    : path.resolve(process.env.STORAGE_DIR);

/**
 * Resolves the on-disk absolute path for a document's preserved original file
 * and confirms it exists. Returns null when no original is available.
 * @param {{originalFilePath?: string|null}} metadata
 * @returns {string|null}
 */
function resolveOriginalPath(metadata = {}) {
  const rel = metadata.originalFilePath || null;
  if (!rel) return null;
  const abs = path.resolve(storageRoot, rel);
  try {
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return null;
  } catch {
    return null;
  }
  return abs;
}

/**
 * Returns the file extension (with leading dot) for a stored document.
 */
function extensionFor(doc) {
  const meta = safeJsonParse(doc.metadata, {}) || {};
  if (meta.originalFilePath) {
    const ext = path.extname(meta.originalFilePath);
    if (ext) return ext;
  }
  return path.extname(doc.filename || "").replace(/^\./, "");
}

/**
 * Lists the servable documents for a workspace as plain objects suitable for
 * returning to the LLM as a JSON string.
 * @param {number} workspaceId
 * @returns {Promise<Array<{docId: string, title: string, extension: string, hasOriginal: boolean, wordCount: number}>>}
 */
async function listServableDocuments(workspaceId) {
  const docs = await Document.forWorkspace(workspaceId);
  return docs.map((doc) => {
    const meta = safeJsonParse(doc.metadata, {}) || {};
    const hasOriginal = !!resolveOriginalPath(meta);
    return {
      docId: doc.docId,
      title: meta.title || doc.filename || "Untitled",
      extension: extensionFor(doc),
      hasOriginal,
      wordCount: meta.wordCount || 0,
    };
  });
}

/**
 * Looks up a document by docId within the given workspace and returns the
 * metadata + on-disk absolute path of its preserved original file, or null
 * when the doc is missing or has no available original.
 * @param {number} workspaceId
 * @param {string} docId
 * @returns {Promise<{doc: object, metadata: object, absPath: string, displayFilename: string, fileSize: number}|null>}
 */
async function resolveServableDocument(workspaceId, docId) {
  const doc = await Document.get({ docId: String(docId), workspaceId });
  if (!doc) return null;
  const meta = safeJsonParse(doc.metadata, {}) || {};
  const absPath = resolveOriginalPath(meta);
  if (!absPath) return null;
  const ext = path.extname(absPath) || `.${extensionFor(doc)}`;
  const displayFilename = `${meta.title || "document"}${ext}`;
  const fileSize = fs.statSync(absPath).size;
  return { doc, metadata: meta, absPath, displayFilename, fileSize };
}

/**
 * Resolves the workspace slug from the invocation context.
 * @param {object} invocation
 * @returns {Promise<{id: number, slug: string}|null>}
 */
async function workspaceFromInvocation(invocation) {
  if (!invocation) return null;
  if (invocation.workspace) {
    return {
      id: invocation.workspace.id,
      slug: invocation.workspace.slug,
    };
  }
  if (invocation.workspace_id) {
    const ws = await Workspace.get({ id: Number(invocation.workspace_id) });
    if (ws) return { id: ws.id, slug: ws.slug };
  }
  return null;
}

module.exports = {
  storageRoot,
  resolveOriginalPath,
  listServableDocuments,
  resolveServableDocument,
  workspaceFromInvocation,
};
