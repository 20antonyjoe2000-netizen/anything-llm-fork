/**
 * SupersessionResolver — intercepts retrieved chunks after vector search,
 * annotates sources with supersession status, and optionally expands
 * context with successor documents' chunks.
 */

const { Document } = require("../../models/documents");
const { SystemSettings } = require("../../models/systemSettings");
const {
  buildSupersessionGraph,
  buildDocSupersessionLookup,
} = require("./graph");

const FEATURE_KEY = "supersession_resolution";
const DEFAULT_MAX_EXPANSION_DEPTH = 5;

const SupersessionResolverSetting = {
  /** Default ON: feature is enabled unless explicitly disabled. */
  async isEnabled() {
    const setting = await SystemSettings.get({ label: FEATURE_KEY });
    return setting?.value !== "disabled";
  },
};

/**
 * Annotate sources with supersession metadata and optionally expand
 * context with successor document chunks.
 *
 * @param {Object} params
 * @param {Object[]} params.sources - enriched sources[] (already have workspaceDocId)
 * @param {Object} params.workspace - workspace row
 * @param {"current"|"historical"|"all"} params.mode - retrieval mode
 * @param {number} params.maxExpansionDepth - max successor docs to expand (default 5)
 * @param {Object} [params.LLMConnector] - needed for re-embedding in expansion
 * @param {Object[]} [params.wsDocs] - pre-fetched workspace_documents rows (avoids an N+1)
 * @returns {{ sources: Object[], stats: Object }}
 */
async function annotateSources({
  sources,
  workspace,
  mode = "current",
  maxExpansionDepth = DEFAULT_MAX_EXPANSION_DEPTH,
  LLMConnector = null,
  wsDocs = null,
}) {
  const stats = { annotatedCount: 0, expandedCount: 0, ambiguousCount: 0 };

  try {
    // Feature-flag gate
    if (!(await SupersessionResolverSetting.isEnabled())) {
      return { sources, stats };
    }

    // Build graph from all workspace docs in a single query (or reuse the
    // pre-fetched list passed by stream.js to avoid a second full scan).
    const workspaceDocs = wsDocs ?? (await Document.forWorkspace(workspace.id));
    if (!workspaceDocs || workspaceDocs.length === 0) {
      return { sources, stats };
    }

    const graph = buildSupersessionGraph(
      workspaceDocs,
      Document.libraryMetadata
    );
    const lookup = buildDocSupersessionLookup(graph);

    // Annotate each source
    for (const source of sources) {
      const docId = source.workspaceDocId || source.docId;
      if (!docId || !lookup.has(docId)) {
        source.supersession = null;
        continue;
      }

      const info = lookup.get(docId);
      const libMeta = graph.libMetaByDocId.get(docId);

      // Resolve current instruction metadata for the supersession explanation
      let currentInstruction = null;
      if (info.currentDocId && info.currentDocId !== docId) {
        const currentLibMeta = graph.libMetaByDocId.get(info.currentDocId);
        const currentDoc = graph.docById.get(info.currentDocId);
        if (currentLibMeta && currentDoc) {
          currentInstruction = {
            documentNumber: currentLibMeta.documentNumber,
            title: currentDoc.filename || "Untitled",
            effectiveDate: currentLibMeta.effectiveDate,
          };
        }
      }

      // Build the source's own identity as the historical reference
      const historicalReference =
        info.displayStatus === "SUPERSEDED"
          ? {
              documentNumber: libMeta.documentNumber,
              title: libMeta.documentNumber || null,
            }
          : null;

      // Templated reason string per status
      let reason = null;
      if (info.displayStatus === "CURRENT") {
        reason = "Selected because this is the latest verified instruction.";
      } else if (info.displayStatus === "SUPERSEDED") {
        if (info.ambiguous) {
          reason =
            "Retrieved for historical context. Successor relationship is ambiguous.";
        } else if (info.brokenRelationship) {
          reason =
            "This document references a newer instruction that is unavailable.";
        } else if (currentInstruction?.documentNumber) {
          reason = `Retrieved for historical context. Replaced by ${currentInstruction.documentNumber}.`;
        } else {
          reason =
            "Retrieved for historical context. Current instruction was preferred.";
        }
      } else if (info.brokenRelationship) {
        reason =
          "This document references a newer instruction that is unavailable.";
      }

      source.supersession = {
        documentType: libMeta.documentType,
        documentNumber: libMeta.documentNumber,
        issueDate: libMeta.issueDate,
        effectiveDate: libMeta.effectiveDate,
        displayStatus: info.displayStatus,
        supersededByDocIds: info.supersededByDocIds,
        currentDocId: info.currentDocId,
        currentInstruction,
        historicalReference,
        ambiguous: info.ambiguous,
        brokenRelationship: info.brokenRelationship,
        reason,
        expanded: false,
      };
      stats.annotatedCount++;

      if (info.displayStatus === "SUPERSEDED") {
        stats.ambiguousCount += info.supersededByDocIds.length > 1 ? 1 : 0;
      }
    }

    // Expansion: only in "current" mode with LLMConnector available
    if (mode !== "current" || !LLMConnector) {
      return { sources, stats };
    }

    // Collect unique currentDocIds from superseded sources
    // that aren't already represented in the sources
    const existingDocIds = new Set(
      sources.map((s) => s.workspaceDocId || s.docId).filter(Boolean)
    );

    const successorDocIds = [];
    for (const source of sources) {
      if (source.supersession?.displayStatus !== "SUPERSEDED") continue;
      const currentDocId = source.supersession.currentDocId;
      if (!currentDocId || existingDocIds.has(currentDocId)) continue;
      if (!successorDocIds.includes(currentDocId))
        successorDocIds.push(currentDocId);
    }

    // Respect expansion depth limit
    const docsToExpand = successorDocIds.slice(0, maxExpansionDepth);
    if (docsToExpand.length === 0) {
      return { sources, stats };
    }

    // Re-query vector DB for successor doc chunks
    const expandedSources = await expandWithSuccessorChunks({
      successorDocIds: docsToExpand,
      query: workspace._lastQuery || "",
      workspace,
      LLMConnector,
      existingSources: sources,
    });

    stats.expandedCount = expandedSources.length;
    sources.push(...expandedSources);

    return { sources, stats };
  } catch (error) {
    console.error(
      `[SupersessionResolver] Error — falling back to unmodified sources:`,
      error.message
    );
    return { sources, stats };
  }
}

/**
 * Re-query the vector DB for chunks belonging to successor documents.
 * Post-filters to keep only chunks whose docId is in successorDocIds.
 */
async function expandWithSuccessorChunks({
  successorDocIds,
  query,
  workspace,
  LLMConnector,
  existingSources,
}) {
  try {
    const { getVectorDbClass } = require("../../utils/helpers");
    const VectorDb = getVectorDbClass();

    // Build a set of existing chunk identifiers for dedup
    const existingChunks = new Set();
    for (const s of existingSources) {
      const key = `${s.workspaceDocId || s.docId}:${s.pageNumber}:${(
        s.text || ""
      ).slice(0, 200)}`;
      existingChunks.add(key);
    }

    // Perform similarity search on the whole workspace, then post-filter
    // to successor docIds. This avoids modifying the vector DB layer with
    // includeDocIds — LanceDB's where() clause is applied post-search.
    const results = await VectorDb.performSimilaritySearch({
      namespace: workspace.slug,
      input: query,
      LLMConnector,
      similarityThreshold: workspace?.similarityThreshold || 0.25,
      topN: Math.max(workspace?.topN || 4, 10),
      filterIdentifiers: [],
      rerank: workspace?.vectorSearchMode === "rerank",
    });

    if (results.message) return [];

    // Filter to successor docIds only and dedup
    const expanded = [];
    const successorSet = new Set(successorDocIds);
    const foundForSuccessor = new Set();
    for (const chunk of results.sources) {
      const chunkDocId = chunk.workspaceDocId || chunk.docId;
      if (!successorSet.has(chunkDocId)) continue;

      const dedupKey = `${chunkDocId}:${chunk.pageNumber}:${(
        chunk.text || ""
      ).slice(0, 200)}`;
      if (existingChunks.has(dedupKey)) continue;

      existingChunks.add(dedupKey);
      chunk.supersession = {
        documentType: chunk.documentType || null,
        documentNumber: chunk.documentNumber || null,
        issueDate: chunk.issueDate || null,
        effectiveDate: chunk.effectiveDate || null,
        displayStatus: "CURRENT",
        supersededByDocIds: [],
        currentDocId: chunkDocId,
        currentInstruction: {
          documentNumber: chunk.documentNumber || null,
          title: chunk.title || "Untitled",
          effectiveDate: chunk.effectiveDate || null,
        },
        historicalReference: null,
        ambiguous: false,
        brokenRelationship: false,
        reason: "Selected because this is the latest verified instruction.",
        expanded: true,
      };
      expanded.push(chunk);
      foundForSuccessor.add(chunkDocId);
    }

    // FORCED INCLUSION: if a successor document produced no chunks above the
    // similarity threshold (its rewrite may use different vocabulary than the
    // user query), re-query that single doc with a floor threshold of 0 so the
    // CURRENT instruction is never silently absent from the prompt.
    for (const successorDocId of successorDocIds) {
      if (foundForSuccessor.has(successorDocId)) continue;
      try {
        const forced = await VectorDb.performSimilaritySearch({
          namespace: workspace.slug,
          input: query,
          LLMConnector,
          similarityThreshold: 0,
          topN: 1,
          filterIdentifiers: [],
          rerank: workspace?.vectorSearchMode === "rerank",
          includeDocIds: [successorDocId],
        });
        const chunk = forced?.sources?.[0];
        if (!chunk) continue;

        const dedupKey = `${successorDocId}:${chunk.pageNumber}:${(
          chunk.text || ""
        ).slice(0, 200)}`;
        if (existingChunks.has(dedupKey)) continue;
        existingChunks.add(dedupKey);

        chunk.supersession = {
          documentType: chunk.documentType || null,
          documentNumber: chunk.documentNumber || null,
          issueDate: chunk.issueDate || null,
          effectiveDate: chunk.effectiveDate || null,
          displayStatus: "CURRENT",
          supersededByDocIds: [],
          currentDocId: successorDocId,
          currentInstruction: {
            documentNumber: chunk.documentNumber || null,
            title: chunk.title || "Untitled",
            effectiveDate: chunk.effectiveDate || null,
          },
          historicalReference: null,
          ambiguous: false,
          brokenRelationship: false,
          reason: "Selected because this is the latest verified instruction.",
          expanded: true,
        };
        expanded.push(chunk);
        console.log(
          `[SupersessionResolver] Forced-included successor chunk for ${successorDocId} (below threshold).`
        );
      } catch (error) {
        console.error(
          `[SupersessionResolver] Forced inclusion failed for ${successorDocId}:`,
          error.message
        );
      }
    }

    return expanded;
  } catch (error) {
    console.error(`[SupersessionResolver] Expansion failed:`, error.message);
    return [];
  }
}

module.exports = {
  SupersessionResolverSetting,
  annotateSources,
};
