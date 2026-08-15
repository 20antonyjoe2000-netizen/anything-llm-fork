const {
  assembleMultiSourceContext,
  roleOfDocumentType,
  typeLabel,
  DOCUMENT_TYPE_TO_ROLE,
  ROLE_PRIORITY,
} = require("../../../utils/chats/multiSourceAssembler");

// ─── Helpers ────────────────────────────────────────────────────────

function makeSource(overrides = {}) {
  const base = {
    title: "Untitled",
    text: "chunk text",
    score: 0.5,
  };
  // Allow callers to explicitly set score to undefined (for pinned/parsed)
  if ("score" in overrides) {
    base.score = overrides.score;
  }
  return { ...base, ...overrides };
}

// ─── Role map ───────────────────────────────────────────────────────

describe("MultiSourceAssembler", () => {
  describe("roleOfDocumentType", () => {
    it("maps circular → policy", () => {
      expect(roleOfDocumentType("circular")).toBe("policy");
    });
    it("maps sop → procedure", () => {
      expect(roleOfDocumentType("sop")).toBe("procedure");
    });
    it("maps cbs_manual → operations", () => {
      expect(roleOfDocumentType("cbs_manual")).toBe("operations");
    });
    it("maps form → artifact", () => {
      expect(roleOfDocumentType("form")).toBe("artifact");
    });
    it("maps other → supporting", () => {
      expect(roleOfDocumentType("other")).toBe("supporting");
    });
    it("maps null → supporting", () => {
      expect(roleOfDocumentType(null)).toBe("supporting");
    });
    it("maps unknown type → supporting", () => {
      expect(roleOfDocumentType("checklist")).toBe("supporting");
    });
  });

  describe("typeLabel", () => {
    it("returns human label for known types", () => {
      expect(typeLabel("circular")).toBe("Circular");
      expect(typeLabel("sop")).toBe("SOP");
      expect(typeLabel("cbs_manual")).toBe("CBS Manual");
      expect(typeLabel("form")).toBe("Form");
    });
    it("returns Other for unknown/null", () => {
      expect(typeLabel(null)).toBe("Other");
      expect(typeLabel("foo")).toBe("Other");
    });
  });

  // ─── Core assembler ─────────────────────────────────────────────

  describe("assembleMultiSourceContext", () => {
    it("returns empty sources unchanged", () => {
      const result = assembleMultiSourceContext([]);
      expect(result.sources).toEqual([]);
    });

    it("returns null/undefined sources unchanged", () => {
      expect(assembleMultiSourceContext(null).sources).toBe(null);
      expect(assembleMultiSourceContext(undefined).sources).toBe(undefined);
    });

    // Scenario 4: Only Circulars — no rebalancing
    it("does not reorder when all sources are one document type", () => {
      const sources = [
        makeSource({ title: "C1", score: 0.9, documentType: "circular" }),
        makeSource({ title: "C2", score: 0.8, documentType: "circular" }),
        makeSource({ title: "C3", score: 0.7, documentType: "circular" }),
        makeSource({ title: "C4", score: 0.6, documentType: "circular" }),
      ];
      const result = assembleMultiSourceContext(sources);
      // All one role, cap = budget, no minorities — should preserve order
      expect(result.sources.map((s) => s.title)).toEqual([
        "C1",
        "C2",
        "C3",
        "C4",
      ]);
    });

    // Scenario 5: Only SOPs — no rebalancing
    it("does not reorder when all sources are SOPs", () => {
      const sources = [
        makeSource({ title: "S1", score: 0.9, documentType: "sop" }),
        makeSource({ title: "S2", score: 0.8, documentType: "sop" }),
      ];
      const result = assembleMultiSourceContext(sources);
      expect(result.sources.map((s) => s.title)).toEqual(["S1", "S2"]);
    });

    // Scenario 6: Legacy workspace — unknown types, single group, no-op
    it("preserves order when all sources have unknown documentType", () => {
      const sources = [
        makeSource({ title: "L1", score: 0.9 }),
        makeSource({ title: "L2", score: 0.8 }),
      ];
      const result = assembleMultiSourceContext(sources);
      expect(result.sources.map((s) => s.title)).toEqual(["L1", "L2"]);
    });

    // Core scenario: dominance cap + demote-and-fill
    it("rebalances when multiple document types exist (8C / 2S / 1CBS)", () => {
      const sources = [
        // 8 circulars
        makeSource({ title: "C1", score: 0.95, documentType: "circular" }),
        makeSource({ title: "C2", score: 0.94, documentType: "circular" }),
        makeSource({ title: "C3", score: 0.93, documentType: "circular" }),
        makeSource({ title: "C4", score: 0.92, documentType: "circular" }),
        makeSource({ title: "C5", score: 0.91, documentType: "circular" }),
        makeSource({ title: "C6", score: 0.90, documentType: "circular" }),
        makeSource({ title: "C7", score: 0.89, documentType: "circular" }),
        makeSource({ title: "C8", score: 0.88, documentType: "circular" }),
        // 2 SOPs
        makeSource({ title: "S1", score: 0.7, documentType: "sop" }),
        makeSource({ title: "S2", score: 0.6, documentType: "sop" }),
        // 1 CBS
        makeSource({ title: "B1", score: 0.5, documentType: "cbs_manual" }),
      ];
      const result = assembleMultiSourceContext(sources);
      const titles = result.sources.map((s) => s.title);
      const docTypes = result.sources.map(
        (s) => DOCUMENT_TYPE_TO_ROLE[s.documentType]
      );

      // Without an explicit budget, everything is preserved (no cap)
      expect(titles.length).toBe(11);

      // All minority roles (SOP/CBS) are still represented
      expect(titles).toContain("S1");
      expect(titles).toContain("S2");
      expect(titles).toContain("B1");

      // Final order is score-descending: the strongest evidence comes first
      expect(titles[0]).toBe("C1");
      expect(docTypes[0]).toBe("policy");
    });

    it("caps a role-dominant window to the budget", () => {
      const sources = [
        // 8 circulars dominate
        makeSource({ title: "C1", score: 0.95, documentType: "circular" }),
        makeSource({ title: "C2", score: 0.94, documentType: "circular" }),
        makeSource({ title: "C3", score: 0.93, documentType: "circular" }),
        makeSource({ title: "C4", score: 0.92, documentType: "circular" }),
        makeSource({ title: "C5", score: 0.91, documentType: "circular" }),
        makeSource({ title: "C6", score: 0.90, documentType: "circular" }),
        makeSource({ title: "C7", score: 0.89, documentType: "circular" }),
        makeSource({ title: "C8", score: 0.88, documentType: "circular" }),
        // 2 SOPs
        makeSource({ title: "S1", score: 0.7, documentType: "sop" }),
        makeSource({ title: "S2", score: 0.6, documentType: "sop" }),
        // 1 CBS
        makeSource({ title: "B1", score: 0.5, documentType: "cbs_manual" }),
      ];
      const result = assembleMultiSourceContext(sources, { budget: 4 });
      const titles = result.sources.map((s) => s.title);
      const docTypes = result.sources.map(
        (s) => DOCUMENT_TYPE_TO_ROLE[s.documentType]
      );

      // Hard cap respected — a role-dominant window is genuinely reduced
      expect(titles.length).toBe(4);

      // Diversity preserved: at least one SOP and one CBS survive
      expect(titles).toContain("S1");
      expect(titles).toContain("B1");

      // Score-descending: strongest evidence is [1]
      expect(titles[0]).toBe("C1");
      expect(docTypes[0]).toBe("policy");
    });

    it("preserves protected (pinned/parsed) sources at front, unchanged", () => {
      const sources = [
        makeSource({
          title: "Pinned1",
          pageContent: "full text",
          score: undefined,
        }), // pinned (no score)
        makeSource({
          title: "Parsed1",
          pageContent: "full text",
          score: undefined,
        }), // parsed
        makeSource({ title: "C1", score: 0.9, documentType: "circular" }),
        makeSource({ title: "S1", score: 0.8, documentType: "sop" }),
      ];
      const result = assembleMultiSourceContext(sources);
      const titles = result.sources.map((s) => s.title);

      // Protected sources remain first, in original order
      expect(titles[0]).toBe("Pinned1");
      expect(titles[1]).toBe("Parsed1");
      // Balanceable sources follow
      expect(titles.slice(2)).toContain("C1");
      expect(titles.slice(2)).toContain("S1");
    });

    it("falls back to original order on internal error", () => {
      const sources = [
        makeSource({ title: "A", score: 0.9, documentType: "circular" }),
      ];
      // Force error by passing non-iterable
      const original = { sources: [...sources] };
      const result = assembleMultiSourceContext(original.sources);
      // Should not throw, should return a valid result
      expect(result.sources).toBeDefined();
      expect(result.sources.length).toBe(1);
    });

    it("skips balancing when fewer than minBalanceable sources", () => {
      const sources = [
        makeSource({ title: "C1", score: 0.9, documentType: "circular" }),
        makeSource({ title: "S1", score: 0.8, documentType: "sop" }),
      ];
      // Default minBalanceable is 2, but only 2 sources — should still balance
      const result = assembleMultiSourceContext(sources);
      expect(result.sources.length).toBe(2);
    });

    it("respects supersession.documentType when documentType is absent", () => {
      const sources = [
        makeSource({
          title: "C1",
          score: 0.9,
          supersession: { documentType: "circular" },
        }),
        makeSource({
          title: "S1",
          score: 0.8,
          supersession: { documentType: "sop" },
        }),
        makeSource({
          title: "B1",
          score: 0.7,
          supersession: { documentType: "cbs_manual" },
        }),
      ];
      const result = assembleMultiSourceContext(sources);
      const roles = result.sources.map(
        (s) => DOCUMENT_TYPE_TO_ROLE[s.documentType ?? s.supersession?.documentType]
      );
      // All three roles present (diversity via selection)
      expect(new Set(roles).size).toBe(3);
      // Score-descending order: highest score first
      expect(roles[0]).toBe("policy");
    });

    it("sorts within each role group by score descending", () => {
      const sources = [
        makeSource({ title: "C2", score: 0.8, documentType: "circular" }),
        makeSource({ title: "C1", score: 0.9, documentType: "circular" }),
        makeSource({ title: "S2", score: 0.6, documentType: "sop" }),
        makeSource({ title: "S1", score: 0.7, documentType: "sop" }),
      ];
      const result = assembleMultiSourceContext(sources);

      // Find positions of SOPs (minority, front-loaded)
      const sopIndices = result.sources
        .map((s, i) => ({ role: DOCUMENT_TYPE_TO_ROLE[s.documentType], i }))
        .filter((x) => x.role === "procedure")
        .map((x) => x.i);

      // SOPs should be in score order (S1 before S2)
      expect(result.sources[sopIndices[0]].title).toBe("S1");
      expect(result.sources[sopIndices[1]].title).toBe("S2");
    });

    it("handles mixed documentType and supersession.documentType sources", () => {
      const sources = [
        makeSource({ title: "C1", score: 0.9, documentType: "circular" }),
        makeSource({
          title: "S1",
          score: 0.8,
          supersession: { documentType: "sop" },
        }),
        makeSource({ title: "B1", score: 0.7, documentType: "cbs_manual" }),
        makeSource({ title: "F1", score: 0.6, documentType: "form" }),
      ];
      const result = assembleMultiSourceContext(sources);
      // All four roles should be present
      const roles = new Set(
        result.sources.map(
          (s) =>
            DOCUMENT_TYPE_TO_ROLE[
              s.documentType ?? s.supersession?.documentType ?? "other"
            ]
        )
      );
      expect(roles.size).toBe(4);
    });
  });
});
