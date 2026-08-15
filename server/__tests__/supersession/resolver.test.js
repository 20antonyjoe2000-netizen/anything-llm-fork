/**
 * Unit tests for the SupersessionResolver forced-inclusion behavior.
 * Mocks the vector DB and document model so the expansion path runs
 * without a real LanceDB or Prisma.
 */
jest.mock("../../models/documents", () => ({
  Document: {
    forWorkspace: jest.fn(),
    libraryMetadata: jest.fn((doc) => {
      try {
        const meta = JSON.parse(doc.metadata);
        return {
          documentType: meta.documentType || "other",
          department: meta.department || null,
          documentNumber: meta.documentNumber || null,
          issueDate: meta.issueDate || null,
          supersedesDocId: meta.supersedesDocId || null,
          effectiveDate: meta.effectiveDate || null,
          verifiedCurrent: meta.verifiedCurrent === true,
        };
      } catch {
        return {
          documentType: "other",
          department: null,
          documentNumber: null,
          issueDate: null,
          supersedesDocId: null,
          effectiveDate: null,
          verifiedCurrent: false,
        };
      }
    }),
  },
}));

jest.mock("../../models/systemSettings", () => ({
  SystemSettings: {
    get: jest.fn().mockResolvedValue({ value: "enabled" }),
  },
}));

const mockVectorDb = {
  performSimilaritySearch: jest.fn(),
};
jest.mock("../../utils/helpers", () => ({
  getVectorDbClass: () => mockVectorDb,
}));

const { annotateSources } = require("../../utils/supersession/resolver");

const wsRows = [
  {
    docId: "doc-a",
    filename: "CO/12/2022.pdf",
    metadata: JSON.stringify({ documentType: "circular" }),
  },
  {
    docId: "doc-b",
    filename: "CO/31/2024.pdf",
    metadata: JSON.stringify({
      documentType: "circular",
      supersedesDocId: "doc-a",
      verifiedCurrent: true,
    }),
  },
];

describe("SupersessionResolver forced inclusion", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    require("../../models/documents").Document.forWorkspace.mockResolvedValue(
      wsRows
    );
  });

  it("forced-includes a successor chunk when the thresholded pass finds none", async () => {
    const superseded = {
      id: "chunk-old",
      title: "CO/12/2022.pdf",
      text: "surrender requires 30 days notice",
      score: 0.6,
      workspaceDocId: "doc-a",
      pageNumber: 2,
    };

    // Thresholded pass (topN >= 10) returns only the superseded chunk.
    // Forced-inclusion call (threshold 0, includeDocIds [doc-b], topN 1)
    // returns the successor's reworded chunk.
    mockVectorDb.performSimilaritySearch.mockImplementation(async (params) => {
      if (params.similarityThreshold === 0) {
        return {
          sources: [
            {
              id: "chunk-new",
              title: "CO/31/2024.pdf",
              text: "locker closure requires 15 days notice under clause 8.2",
              score: 0.05,
              workspaceDocId: "doc-b",
              pageNumber: 3,
              documentType: "circular",
              documentNumber: "CO/31/2024",
            },
          ],
          message: null,
        };
      }
      return { sources: [superseded], message: null };
    });

    const result = await annotateSources({
      sources: [superseded],
      workspace: {
        id: 1,
        slug: "__global__",
        _lastQuery: "notice period to surrender locker",
        topN: 4,
        similarityThreshold: 0.25,
        vectorSearchMode: "default",
      },
      mode: "current",
      maxExpansionDepth: 5,
      LLMConnector: { embedTextInput: jest.fn() },
    });

    const current = result.sources.find(
      (s) => s.workspaceDocId === "doc-b"
    );
    expect(current).toBeDefined();
    expect(current.supersession.expanded).toBe(true);
    expect(current.supersession.displayStatus).toBe("CURRENT");

    // The forced call used a floor threshold scoped to the successor doc
    const forcedCall = mockVectorDb.performSimilaritySearch.mock.calls.find(
      (c) => c[0].similarityThreshold === 0
    );
    expect(forcedCall).toBeDefined();
    expect(forcedCall[0].includeDocIds).toEqual(["doc-b"]);
    expect(forcedCall[0].topN).toBe(1);
  });

  it("does not force-include when the thresholded pass already found the successor", async () => {
    const superseded = {
      id: "chunk-old",
      title: "CO/12/2022.pdf",
      text: "surrender requires 30 days notice",
      score: 0.6,
      workspaceDocId: "doc-a",
      pageNumber: 2,
    };
    const alreadyCurrent = {
      id: "chunk-current",
      title: "CO/31/2024.pdf",
      text: "locker closure requires 15 days notice",
      score: 0.7,
      workspaceDocId: "doc-b",
      pageNumber: 3,
      documentType: "circular",
      documentNumber: "CO/31/2024",
    };

    mockVectorDb.performSimilaritySearch.mockResolvedValue({
      sources: [superseded, alreadyCurrent],
      message: null,
    });

    const result = await annotateSources({
      sources: [superseded],
      workspace: {
        id: 1,
        slug: "__global__",
        _lastQuery: "notice period to surrender locker",
        topN: 4,
        similarityThreshold: 0.25,
        vectorSearchMode: "default",
      },
      mode: "current",
      maxExpansionDepth: 5,
      LLMConnector: { embedTextInput: jest.fn() },
    });

    const current = result.sources.filter(
      (s) => s.workspaceDocId === "doc-b"
    );
    expect(current).toHaveLength(1);
    expect(current[0].supersession.expanded).toBe(true);

    // No forced call with a zero threshold was made
    const forcedCalls = mockVectorDb.performSimilaritySearch.mock.calls.filter(
      (c) => c[0].similarityThreshold === 0
    );
    expect(forcedCalls).toHaveLength(0);
  });
});
