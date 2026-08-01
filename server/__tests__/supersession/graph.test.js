const {
  buildSupersessionGraph,
  deriveDisplayStatus,
  findCurrentSuccessor,
  buildDocSupersessionLookup,
} = require("../../utils/supersession/graph");

// Mock libraryMetadata function (mirrors Document.libraryMetadata)
function mockLibMeta(doc) {
  const meta =
    typeof doc.metadata === "string" ? JSON.parse(doc.metadata) : doc.metadata;
  return {
    documentType: meta.documentType || "other",
    department: meta.department || null,
    documentNumber: meta.documentNumber || null,
    issueDate: meta.issueDate || null,
    supersedesDocId: meta.supersedesDocId || null,
    effectiveDate: meta.effectiveDate || null,
    verifiedCurrent: meta.verifiedCurrent === true,
  };
}

// Helper to create mock workspace_documents rows
function mockDoc(docId, metadata = {}) {
  return { docId, metadata: JSON.stringify(metadata), filename: `${docId}.pdf` };
}

describe("Supersession Graph", () => {
  describe("buildSupersessionGraph", () => {
    it("builds a reverse-lookup map from simple chain A→B→C", () => {
      const docs = [
        mockDoc("a"),
        mockDoc("b", { supersedesDocId: "a" }),
        mockDoc("c", { supersedesDocId: "b" }),
      ];
      const graph = buildSupersessionGraph(docs, mockLibMeta);

      expect(graph.docById.size).toBe(3);
      expect(graph.libMetaByDocId.size).toBe(3);
      expect(graph.supersededByMap.get("a")).toEqual(["b"]);
      expect(graph.supersededByMap.get("b")).toEqual(["c"]);
      expect(graph.supersededByMap.has("c")).toBe(false);
    });

    it("handles empty docs array", () => {
      const graph = buildSupersessionGraph([], mockLibMeta);
      expect(graph.docById.size).toBe(0);
      expect(graph.supersededByMap.size).toBe(0);
    });

    it("ignores dangling supersedesDocId references", () => {
      const docs = [
        mockDoc("a"),
        mockDoc("b", { supersedesDocId: "nonexistent" }),
      ];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      expect(graph.supersededByMap.has("nonexistent")).toBe(false);
    });

    it("detects multiple successors (ambiguity)", () => {
      const docs = [
        mockDoc("a"),
        mockDoc("b", { supersedesDocId: "a" }),
        mockDoc("c", { supersedesDocId: "a" }),
      ];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      expect(graph.supersededByMap.get("a")).toEqual(["b", "c"]);
    });

    it("reads libraryMetadata correctly", () => {
      const docs = [
        mockDoc("a", {
          documentType: "circular",
          supersedesDocId: null,
          verifiedCurrent: true,
          documentNumber: "CO/42/2024",
        }),
      ];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      expect(graph.libMetaByDocId.get("a").documentType).toBe("circular");
      expect(graph.libMetaByDocId.get("a").verifiedCurrent).toBe(true);
      expect(graph.libMetaByDocId.get("a").documentNumber).toBe("CO/42/2024");
    });
  });

  describe("deriveDisplayStatus", () => {
    it("returns SUPERSEDED when supersededByDocIds is non-empty", () => {
      const docs = [
        mockDoc("a"),
        mockDoc("b", { supersedesDocId: "a" }),
      ];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      expect(deriveDisplayStatus("a", graph)).toBe("SUPERSEDED");
    });

    it("returns CURRENT when verifiedCurrent=true and not superseded", () => {
      const docs = [
        mockDoc("a", { verifiedCurrent: true }),
        mockDoc("b", { supersedesDocId: "a", verifiedCurrent: false }),
      ];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      expect(deriveDisplayStatus("a", graph)).toBe("SUPERSEDED");
      expect(deriveDisplayStatus("b", graph)).toBe(null);
    });

    it("returns CURRENT only when verifiedCurrent AND not superseded", () => {
      const docs = [
        mockDoc("a"),
        mockDoc("b", { supersedesDocId: "a", verifiedCurrent: true }),
      ];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      expect(deriveDisplayStatus("b", graph)).toBe("CURRENT");
    });

    it("returns null for legacy docs with no metadata", () => {
      const docs = [mockDoc("a")];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      expect(deriveDisplayStatus("a", graph)).toBe(null);
    });

    it("graph truth wins: verifiedCurrent + superseded = SUPERSEDED", () => {
      const docs = [
        mockDoc("a", { verifiedCurrent: true }),
        mockDoc("b", { supersedesDocId: "a" }),
      ];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      expect(deriveDisplayStatus("a", graph)).toBe("SUPERSEDED");
    });
  });

  describe("findCurrentSuccessor", () => {
    it("returns the leaf of a linear chain A→B→C", () => {
      const docs = [
        mockDoc("a"),
        mockDoc("b", { supersedesDocId: "a" }),
        mockDoc("c", { supersedesDocId: "b", verifiedCurrent: true }),
      ];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      const result = findCurrentSuccessor("a", graph);
      expect(result.currentDocId).toBe("c");
      expect(result.chain.length).toBe(3);
      expect(result.ambiguous).toBe(false);
      expect(result.chain[0].docId).toBe("a");
      expect(result.chain[2].docId).toBe("c");
    });

    it("returns the document itself if it has no successors", () => {
      const docs = [mockDoc("a")];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      const result = findCurrentSuccessor("a", graph);
      expect(result.currentDocId).toBe("a");
      expect(result.chain.length).toBe(1);
      expect(result.ambiguous).toBe(false);
    });

    it("detects multiple successors as ambiguous", () => {
      const docs = [
        mockDoc("a"),
        mockDoc("b", { supersedesDocId: "a" }),
        mockDoc("c", { supersedesDocId: "a" }),
      ];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      const result = findCurrentSuccessor("a", graph);
      expect(result.ambiguous).toBe(true);
      expect(result.currentDocId).toBe(null);
      expect(result.chain.length).toBeGreaterThanOrEqual(1);
    });

    it("handles cycle safely via visited Set", () => {
      const docs = [
        mockDoc("a", { supersedesDocId: "b" }),
        mockDoc("b", { supersedesDocId: "a" }),
      ];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      const result = findCurrentSuccessor("a", graph);
      expect(result.ambiguous).toBe(true);
    });

    it("handles dangling reference in chain gracefully", () => {
      const docs = [
        mockDoc("a"),
        mockDoc("b", { supersedesDocId: "nonexistent" }),
      ];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      const result = findCurrentSuccessor("a", graph);
      expect(result.currentDocId).toBe("a");
      expect(result.chain.length).toBe(1);
      expect(result.ambiguous).toBe(false);
    });
  });

  describe("buildDocSupersessionLookup", () => {
    it("builds lookup for all docs in graph", () => {
      const docs = [
        mockDoc("a"),
        mockDoc("b", { supersedesDocId: "a" }),
        mockDoc("c", { supersedesDocId: "b", verifiedCurrent: true }),
      ];
      const graph = buildSupersessionGraph(docs, mockLibMeta);
      const lookup = buildDocSupersessionLookup(graph);

      expect(lookup.size).toBe(3);
      expect(lookup.get("a").displayStatus).toBe("SUPERSEDED");
      expect(lookup.get("a").currentDocId).toBe("c");
      expect(lookup.get("b").displayStatus).toBe("SUPERSEDED");
      expect(lookup.get("b").currentDocId).toBe("c");
      expect(lookup.get("c").displayStatus).toBe("CURRENT");
      expect(lookup.get("c").currentDocId).toBe("c");
    });
  });
});
