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
 * falls back to a one-shot Document.forWorkspace lookup (or a pre-fetched list
 * to avoid a second full scan per chat message).
 *
 * @param {Object[]} sources - mutable sources array
 * @param {Object} workspace - workspace row (must have .id)
 * @param {Object[]} [wsDocs] - pre-fetched workspace_documents rows
 * @returns {Promise<void>}
 */
async function enrichDocumentTypes(sources, workspace, wsDocs = null) {
  const balanceable = sources.filter(
    (s) => s.score != null && !s.documentType && !s.supersession?.documentType
  );
  if (balanceable.length === 0) return;

  const workspaceDocs = wsDocs ?? (await Document.forWorkspace(workspace.id));
  if (!workspaceDocs || workspaceDocs.length === 0) return;

  const docTypeMap = new Map();
  for (const doc of workspaceDocs) {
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
 * Goals (order of precedence):
 *   1. Respect a real context budget — never grow the prompt.
 *   2. Preserve per-role representation (diversity) so no single document
 *      type monopolizes the window.
 *   3. Final ordering is score-descending so the strongest evidence is
 *      citation [1] and the LLM reads the most relevant chunk first.
 *
 * @param {Object[]} sources - enriched sources (preferably post-resolver)
 * @param {Object} [opts]
 * @param {number} [opts.minBalanceable=2] - skip balancing if fewer balanceable sources
 * @param {number} [opts.budget=null] - hard cap on balanceable sources kept
 *        (null/undefined = no cap; stream.js passes workspace.topN)
 * @returns {{ sources: Object[] }} new ordered array (or original on failure)
 */
function assembleMultiSourceContext(sources, opts = {}) {
  const { minBalanceable = 2, budget = null } = opts;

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

    // Determine active roles. The budget is a REAL cap now: when a single
    // role dominates, the output is trimmed to it.
    const activeRoles = ROLE_PRIORITY.filter((r) => groups.get(r).length > 0);
    const budgetCount =
      budget != null && budget > 0
        ? Math.min(balanceable.length, Math.floor(budget))
        : balanceable.length;

    // Allocation strategy:
    //   Round 1 — guarantee at least one source per active role (diversity).
    //   Round 2 — fill remaining budget with the highest-scored leftovers.
    // This caps the window while never dropping a minority role entirely.
    const allocated = [];
    const used = new Set();
    for (const role of activeRoles) {
      const top = groups.get(role)[0];
      allocated.push(top);
      used.add(top);
    }

    const rest = balanceable
      .filter((s) => !used.has(s))
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    const remaining = budgetCount - allocated.length;
    if (remaining > 0 && rest.length > 0) {
      allocated.push(...rest.slice(0, remaining));
    }

    // Hard-cap guard: if the budget is smaller than the number of active roles
    // (rare), trim the weakest allocated source to honor the budget.
    if (allocated.length > budgetCount) {
      allocated.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
      allocated.length = budgetCount;
    }

    // Final ordering: score-descending so the strongest evidence is citation
    // [1]. Per-role diversity is preserved by selection above.
    allocated.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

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
