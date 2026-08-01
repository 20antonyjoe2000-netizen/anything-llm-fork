/**
 * MultiSourceContextAssembler — rebalances retrieved RAG context by
 * evidence role to prevent any single document type from overwhelming
 * the LLM prompt. Semantic similarity remains the primary ranking signal;
 * this module only reorders and, when necessary, reduces already-retrieved
 * sources to increase document diversity.
 *
 * Design: pure function, no Prisma, no LLM calls, no vector searches.
 * Mirrors supersession/graph.js for testability.
 */

const { Document } = require("../../models/documents");
const { SystemSettings } = require("../../models/systemSettings");

// ─── Role Map ───────────────────────────────────────────────────────
// Evidence roles are the stable abstraction; document types are one
// way of mapping into them. New document types only need a row here.

const DOCUMENT_TYPE_TO_ROLE = {
  circular: "policy",
  sop: "procedure",
  cbs_manual: "operations",
  form: "artifact",
  other: "supporting",
};

const ROLE_PRIORITY = [
  "policy",
  "procedure",
  "operations",
  "artifact",
  "supporting",
];

const TYPE_LABEL = {
  circular: "Circular",
  sop: "SOP",
  cbs_manual: "CBS Manual",
  form: "Form",
  other: "Other",
};

/**
 * Map a documentType string to its evidence role.
 * @param {string|null} documentType
 * @returns {string} role name
 */
const roleOfDocumentType = (documentType) =>
  DOCUMENT_TYPE_TO_ROLE[documentType] ?? "supporting";

// ─── Feature Flag ───────────────────────────────────────────────────

const FEATURE_KEY = "multi_source_assembler";

const MultiSourceAssembler = {
  /** Default ON: feature is enabled unless explicitly disabled. */
  async isEnabled() {
    const setting = await SystemSettings.get({ label: FEATURE_KEY });
    return setting?.value !== "disabled";
  },
};

// ─── Document Type Enrichment ───────────────────────────────────────

/**
 * Stamp `source.documentType` on every balanceable source that lacks it.
 * Uses source.supersession?.documentType when available (set by resolver);
 * falls back to a one-shot Document.forWorkspace lookup.
 *
 * @param {Object[]} sources - mutable sources array
 * @param {Object} workspace - workspace row (must have .id)
 * @returns {Promise<void>}
 */
async function enrichDocumentTypes(sources, workspace) {
  const balanceable = sources.filter(
    (s) => s.score != null && !s.documentType && !s.supersession?.documentType
  );
  if (balanceable.length === 0) return;

  const wsDocs = await Document.forWorkspace(workspace.id);
  if (!wsDocs || wsDocs.length === 0) return;

  const docTypeMap = new Map();
  for (const doc of wsDocs) {
    const libMeta = Document.libraryMetadata(doc);
    docTypeMap.set(doc.docId, libMeta.documentType);
  }

  for (const source of balanceable) {
    const docId = source.workspaceDocId || source.docId;
    if (docId && docTypeMap.has(docId)) {
      source.documentType = docTypeMap.get(docId);
    }
  }
}

// ─── Pure Assembler ─────────────────────────────────────────────────

/**
 * Rebalance a sources[] array by evidence role.
 *
 * @param {Object[]} sources - enriched sources (preferably post-resolver)
 * @param {Object} [opts]
 * @param {number} [opts.minBalanceable=2] - skip balancing if fewer balanceable sources
 * @returns {{ sources: Object[] }} new ordered array (or original on failure)
 */
function assembleMultiSourceContext(sources, opts = {}) {
  const { minBalanceable = 2 } = opts;

  if (!Array.isArray(sources) || sources.length === 0) {
    return { sources };
  }

  try {
    // Partition: protected (pinned/parsed — no score, carry pageContent)
    // vs balanceable (vector search + resolver expansion — have score)
    const protected_ = [];
    const balanceable = [];
    for (const source of sources) {
      if (source.score != null) {
        balanceable.push(source);
      } else {
        protected_.push(source);
      }
    }

    // Nothing to balance
    if (balanceable.length < minBalanceable) {
      return { sources };
    }

    // Classify each balanceable source into a role
    const groups = new Map(); // role → [source, ...]
    for (const role of ROLE_PRIORITY) groups.set(role, []);

    for (const source of balanceable) {
      const docType =
        source.documentType ?? source.supersession?.documentType ?? null;
      const role = roleOfDocumentType(docType);
      groups.get(role).push(source);
    }

    // Sort each group by score descending (most relevant first)
    for (const [, group] of groups) {
      group.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    }

    // Determine active roles and dynamic per-role cap
    const activeRoles = ROLE_PRIORITY.filter((r) => groups.get(r).length > 0);
    const budget = balanceable.length;
    const perRoleCap = Math.ceil(budget / activeRoles.length);

    // Allocate: iterate in REVERSE priority order (minorities first)
    // so that smaller roles appear at the front of the output.
    const allocated = [];
    const leftovers = [];
    for (const role of [...activeRoles].reverse()) {
      const group = groups.get(role);
      const take = Math.min(group.length, perRoleCap);
      allocated.push(...group.slice(0, take));
      leftovers.push(...group.slice(take));
    }

    // Sort leftovers by score desc for filler pass
    leftovers.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

    // Fill remaining budget slots with highest-scored leftovers
    const remaining = budget - allocated.length;
    if (remaining > 0 && leftovers.length > 0) {
      allocated.push(...leftovers.slice(0, remaining));
    }

    return { sources: [...protected_, ...allocated] };
  } catch (error) {
    console.error(
      `[MultiSourceAssembler] Error — falling back to original order:`,
      error.message
    );
    return { sources };
  }
}

// ─── Helpers ────────────────────────────────────────────────────────

/**
 * Get the human-readable label for a document type.
 * @param {string|null} documentType
 * @returns {string}
 */
const typeLabel = (documentType) => TYPE_LABEL[documentType] ?? "Other";

module.exports = {
  DOCUMENT_TYPE_TO_ROLE,
  ROLE_PRIORITY,
  TYPE_LABEL,
  roleOfDocumentType,
  typeLabel,
  MultiSourceAssembler,
  enrichDocumentTypes,
  assembleMultiSourceContext,
};
