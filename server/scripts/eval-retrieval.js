/* Retrieval evaluation harness.
 * Runs the configured embedder + LanceDB search over the __global__ workspace
 * for each gold-set query and reports top-1/top-4 precision + nDCG@4.
 *
 * Usage (from server/):
 *   NODE_ENV=development node scripts/eval-retrieval.js [--threshold 0.25] [--rerank]
 */
const path = require("path");
const fs = require("fs");

process.env.NODE_ENV = process.env.NODE_ENV || "development";
require("dotenv").config({
  path: `.env.${process.env.NODE_ENV}`,
});

const args = process.argv.slice(2);
const thresholdIdx = args.indexOf("--threshold");
const threshold = thresholdIdx >= 0 ? parseFloat(args[thresholdIdx + 1]) : 0.25;
const rerank = args.includes("--rerank");

(async () => {
  const { getVectorDbClass } = require("../utils/helpers");
  const { getLLMProvider } = require("../utils/helpers");
  const { GLOBAL_SLUG } = require("../utils/helpers/globalWorkspace");

  const gold = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "eval-goldset.json"), "utf8")
  ).queries;

  const VectorDb = getVectorDbClass();
  const LLMConnector = getLLMProvider();

  const scores = [];
  let top1 = 0;
  let top4 = 0;

  console.log(
    `\n=== Retrieval Eval | threshold=${threshold} rerank=${rerank} | ${gold.length} queries ===`
  );
  for (const { q, expectedDocId } of gold) {
    const res = await VectorDb.performSimilaritySearch({
      namespace: GLOBAL_SLUG,
      input: q,
      LLMConnector,
      similarityThreshold: threshold,
      topN: 4,
      filterIdentifiers: [],
      rerank,
    });

    const sources = res.sources || [];
    const retrieved = sources.map((s) => s.workspaceDocId || s.docId);
    const hitTop1 = retrieved[0] === expectedDocId;
    const hitTop4 = retrieved.includes(expectedDocId);

    // nDCG@4 (binary relevance)
    let dcg = 0;
    let idcg = 0;
    for (let i = 0; i < Math.min(retrieved.length, 4); i++) {
      if (retrieved[i] === expectedDocId) dcg += 1 / Math.log2(i + 2);
    }
    idcg = 1 / Math.log2(2); // 1 relevant doc at rank 1
    const ndcg = idcg > 0 ? dcg / idcg : 0;

    top1 += hitTop1 ? 1 : 0;
    top4 += hitTop4 ? 1 : 0;
    scores.push({
      q: q.slice(0, 45),
      expected: expectedDocId.slice(0, 8),
      retrieved: retrieved.slice(0, 4).map((d) => (d || "none").slice(0, 8)),
      hitTop1,
      hitTop4,
      ndcg: +ndcg.toFixed(3),
    });
  }

  for (const s of scores) {
    console.log(
      `${s.hitTop1 ? "OK " : "X  "} [${s.expected}] ${s.q.padEnd(46)} -> ${s.retrieved.join(",")} ndcg=${s.ndcg}`
    );
  }

  const n = gold.length;
  console.log(
    `\nTop-1 precision: ${top1}/${n} (${((top1 / n) * 100).toFixed(1)}%)` +
      ` | Top-4 recall: ${top4}/${n} (${((top4 / n) * 100).toFixed(1)}%)` +
      ` | Mean nDCG@4: ${(scores.reduce((a, s) => a + s.ndcg, 0) / n).toFixed(3)}`
  );
  process.exit(0);
})().catch((e) => {
  console.error("Eval failed:", e.message);
  process.exit(1);
});
