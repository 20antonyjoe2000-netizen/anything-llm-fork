/**
 * Resets the vector store after a chunking-config change
 * (text_splitter_chunk_size / text_splitter_chunk_overlap).
 *
 * Unlike `resetAllVectorStores` (used for provider/embedding changes), this
 * keeps `workspace_documents` rows — the docs stay listed, but their vectors
 * must be rebuilt because the chunk boundaries changed. Without dropping the
 * LanceDB namespaces + document_vectors here, old chunks from the previous
 * chunking would remain searchable forever, silently mixed with new ones.
 * @returns {Promise<boolean>}
 */
async function resetVectorStoreForChunkSettings() {
  const { Workspace } = require("../../models/workspace");
  const { DocumentVectors } = require("../../models/vectors");
  const { purgeEntireVectorCache } = require("../files");
  const { getVectorDbClass } = require("../helpers");
  try {
    const workspaces = await Workspace.where();
    purgeEntireVectorCache();
    await DocumentVectors.delete();

    const VectorDb = getVectorDbClass();
    for (const workspace of workspaces) {
      try {
        await VectorDb["delete-namespace"]({ namespace: workspace.slug });
      } catch (e) {
        // Namespace may not exist yet — acceptable.
        console.log(e.message);
      }
    }
    console.log(
      "Reset vector namespaces after chunk-setting change. All documents must be re-embedded."
    );
    return true;
  } catch (error) {
    console.error("Failed to reset vector stores for chunk change:", error);
    return false;
  }
}

module.exports = { resetVectorStoreForChunkSettings };
