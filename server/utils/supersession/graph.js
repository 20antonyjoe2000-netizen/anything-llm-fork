/**
 * Supersession graph logic — pure functions, no DB I/O.
 *
 * Ported from server/endpoints/workspaceDocuments.js:48-101.
 * Canonical home for graph construction, display-status derivation,
 * and successor-chain traversal. The endpoint could later import
 * this module instead of inlining the same logic.
 */

/**
 * Build a supersession graph from an array of workspace_documents rows.
 * @param {Object[]} docs - raw Prisma workspace_documents rows
 * @param {Function} libraryMetadataFn - function(doc) => { supersedesDocId, verifiedCurrent, ... }
 * @returns {{ docById: Map, libMetaByDocId: Map, supersededByMap: Map }}
 */
function buildSupersessionGraph(docs, libraryMetadataFn) {
  const docById = new Map();
  const libMetaByDocId = new Map();

  for (const doc of docs) {
    docById.set(doc.docId, doc);
    libMetaByDocId.set(doc.docId, libraryMetadataFn(doc));
  }

  // Reverse lookup: targetDocId → [docIds that supersede it]
  const supersededByMap = new Map();
  for (const doc of docs) {
    const libMeta = libMetaByDocId.get(doc.docId);
    const target = libMeta.supersedesDocId;
    if (target && docById.has(target)) {
      if (!supersededByMap.has(target)) supersededByMap.set(target, []);
      supersededByMap.get(target).push(doc.docId);
    }
  }

  return { docById, libMetaByDocId, supersededByMap };
}

/**
 * Derive display status for a document within a graph.
 * Graph truth wins: isSuperseded is checked before verifiedCurrent.
 * @param {string} docId
 * @param {{ supersededByMap: Map, libMetaByDocId: Map }} graph
 * @returns {"SUPERSEDED" | "CURRENT" | null}
 */
function deriveDisplayStatus(docId, { supersededByMap, libMetaByDocId }) {
  const supersededByDocIds = supersededByMap.get(docId) || [];
  if (supersededByDocIds.length > 0) return "SUPERSEDED";
  const libMeta = libMetaByDocId.get(docId);
  if (libMeta?.verifiedCurrent) return "CURRENT";
  return null;
}

/**
 * Forward-walk the supersession chain from a document to its current successor.
 * Uses an in-memory graph (no DB I/O). Visited Set guards against cycles.
 *
 * @param {string} startDocId
 * @param {{ docById: Map, libMetaByDocId: Map, supersededByMap: Map }} graph
 * @returns {{ currentDocId: string|null, chain: Object[], ambiguous: boolean }}
 */
function findCurrentSuccessor(startDocId, graph) {
  const { docById, libMetaByDocId, supersededByMap } = graph;
  const chain = [];
  const visited = new Set();
  let walkerId = startDocId;
  let ambiguous = false;

  while (walkerId && docById.has(walkerId)) {
    if (visited.has(walkerId)) {
      ambiguous = true;
      break;
    }
    visited.add(walkerId);

    const doc = docById.get(walkerId);
    const libMeta = libMetaByDocId.get(walkerId);
    chain.push({
      docId: walkerId,
      documentNumber: libMeta.documentNumber,
      title: doc.filename || "Untitled",
      issueDate: libMeta.issueDate,
      displayStatus: deriveDisplayStatus(walkerId, graph),
    });

    const successors = supersededByMap.get(walkerId) || [];
    if (successors.length === 0) break;
    if (successors.length > 1) {
      ambiguous = true;
      break;
    }
    walkerId = successors[0];
  }

  const currentDocId =
    !ambiguous && chain.length > 0 ? chain[chain.length - 1].docId : null;

  return { currentDocId, chain, ambiguous };
}

/**
 * Build a lookup of docId → { displayStatus, currentDocId, supersededByDocIds }
 * for all documents in the graph. Used by the resolver to annotate sources.
 * @param {{ docById: Map, libMetaByDocId: Map, supersededByMap: Map }} graph
 * @returns {Map<string, { displayStatus: string|null, currentDocId: string|null, supersededByDocIds: string[] }>}
 */
function buildDocSupersessionLookup(graph) {
  const { docById, libMetaByDocId } = graph;
  const lookup = new Map();

  for (const docId of docById.keys()) {
    const displayStatus = deriveDisplayStatus(docId, graph);
    const { currentDocId, ambiguous } = findCurrentSuccessor(docId, graph);
    const supersededByDocIds = graph.supersededByMap.get(docId) || [];
    const libMeta = libMetaByDocId.get(docId);
    const brokenRelationship = !!(
      libMeta.supersedesDocId && !docById.has(libMeta.supersedesDocId)
    );
    lookup.set(docId, {
      displayStatus,
      currentDocId,
      supersededByDocIds,
      ambiguous,
      brokenRelationship,
    });
  }

  return lookup;
}

module.exports = {
  buildSupersessionGraph,
  deriveDisplayStatus,
  findCurrentSuccessor,
  buildDocSupersessionLookup,
};
