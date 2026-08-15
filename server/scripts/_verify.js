process.env.NODE_ENV = process.env.NODE_ENV || "development";
require("dotenv").config({ path: `.env.${process.env.NODE_ENV}` });
const { getVectorDbClass } = require("../utils/helpers");
const { getLLMProvider } = require("../utils/helpers");
const { GLOBAL_SLUG } = require("../utils/helpers/globalWorkspace");

const queries = [
  "what is the list of documents to be uploaded in DEVA",
  "list of documents to be uploaded in DEVA",
  "what documents are to be uploaded in DEVA portal",
];
(async () => {
  const VectorDb = getVectorDbClass();
  const LLMConnector = getLLMProvider();
  for (const q of queries) {
    const res = await VectorDb.performSimilaritySearch({
      namespace: GLOBAL_SLUG, input: q, LLMConnector,
      similarityThreshold: 0.25, topN: 4, filterIdentifiers: [], rerank: false,
    });
    console.log(`\n=== Q: "${q}"`);
    for (const s of res.sources || []) {
      const id = s.workspaceDocId || s.docId;
      const isDAMC = (id||"").includes("7081b8fc");
      const hasList = (s.text||"").includes("Top Sheet");
      console.log(`  [${isDAMC?"DAMC<<<":(s.title||id).slice(0,22)}] page=${s.pageNumber} score=${(s.score??0).toFixed(4)} list=${hasList?"YES<<":"no"}`);
    }
  }
  process.exit(0);
})().catch(e => { console.error("FAIL:", e.message); process.exit(1); });
