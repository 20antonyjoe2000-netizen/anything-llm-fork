const fs = require("fs");
const path = require("path");
const { default: slugify } = require("slugify");
const { log, conclude } = require("./helpers/index.js");
const { WorkspaceParsedFiles } = require("../models/workspaceParsedFiles.js");
const { directUploadsPath } = require("../utils/files");
const { Document } = require("../models/documents");
const { safeJsonParse } = require("../utils/http");
const { getVectorDbClass } = require("../utils/helpers");

const storageRoot =
  process.env.NODE_ENV === "development"
    ? path.resolve(__dirname, "../storage")
    : path.resolve(process.env.STORAGE_DIR);

/**
 * Sweep orphaned vector rows out of the LanceDB namespace for every workspace.
 *
 * Deleted documents (e.g. removeDocuments / Document.delete) remove the
 * workspace_documents row and the document_vectors rows, but the actual vectors
 * can be left behind in LanceDB when the vectorId lookup comes back empty or a
 * previous deletion path didn't reach `deleteDocumentFromNamespace`. Those stale
 * chunks then compete in similarity search and can crowd out the correct
 * document (a deleted mega-document polluted every DEVA query in this repo).
 *
 * This compares every LanceDB row's workspaceDocId against the live
 * workspace_documents table and deletes rows for docIds with no DB record.
 * Deletes are batched by row `id` (the same column `deleteDocumentFromNamespace`
 * filters on). Silent on errors — a failed sweep must never abort the job.
 */
async function sweepOrphanVectors() {
  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient();

  try {
    const workspaces = await prisma.workspaces.findMany({
      select: { slug: true },
    });
    const liveDocIds = new Set(
      (
        await prisma.workspace_documents.findMany({ select: { docId: true } })
      ).map((d) => d.docId)
    );

    const VectorDb = getVectorDbClass();
    const { client } = await VectorDb.connect();

    for (const { slug } of workspaces) {
      let table = null;
      try {
        table = await client.openTable(slug);
      } catch {
        continue; // namespace doesn't exist — nothing to sweep
      }

      let rows = [];
      try {
        rows = await table.query().limit(1_000_000).toArray();
      } catch (e) {
        log(`  ${slug}: vector scan failed — ${e.message}`);
        continue;
      }

      const orphanRowIds = rows
        .filter((r) => !liveDocIds.has(r.workspaceDocId || r.id))
        .map((r) => r.id);

      if (orphanRowIds.length === 0) {
        log(`  ${slug}: no orphan vectors`);
        continue;
      }

      log(`  ${slug}: ${orphanRowIds.length} orphan vector(s) found`);
      const BATCH = 500;
      for (let i = 0; i < orphanRowIds.length; i += BATCH) {
        const batch = orphanRowIds.slice(i, i + BATCH);
        const idList = batch.map((id) => `'${id}'`).join(",");
        try {
          await table.delete(`id IN (${idList})`);
        } catch (e) {
          log(`  ${slug}: batch delete failed — ${e.message}`);
        }
      }
      log(`  ${slug}: purged orphan vectors`);
    }
  } catch (e) {
    log(`Orphan vector sweep errored: ${e.message}`);
  } finally {
    await prisma.$disconnect();
  }
}

async function batchDeleteFiles(filesToDelete, batchSize = 500) {
  let deletedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < filesToDelete.length; i += batchSize) {
    const batch = filesToDelete.slice(i, i + batchSize);

    try {
      await Promise.all(
        batch.map((filePath) => {
          if (!fs.existsSync(filePath)) return;
          if (fs.lstatSync(filePath).isDirectory())
            fs.rmSync(filePath, { recursive: true });
          else fs.unlinkSync(filePath);
        })
      );
      deletedCount += batch.length;

      log(
        `Deleted batch ${Math.floor(i / batchSize) + 1}: ${batch.length} files`
      );
    } catch {
      // If batch fails, try individual files sync
      for (const filePath of batch) {
        try {
          fs.unlinkSync(filePath);
          deletedCount++;
        } catch (fileErr) {
          failedCount++;
          log(`Failed to delete ${filePath}: ${fileErr.message}`);
        }
      }
    }
  }

  return { deletedCount, failedCount };
}

(async () => {
  try {
    log("Sweeping orphan vectors from vector DB...");
    await sweepOrphanVectors();

    const filesToDelete = [];
    const knownFiles = await WorkspaceParsedFiles.where({}, null, null, {
      filename: true,
    })
      // Slugify the filename to match the direct uploads naming convention otherwise
      // files with spaces will not result in a match and will be pruned when attached to a thread.
      // This could then result in files showing "Attached" but the model not seeing them during chat.
      .then((files) => new Set(files.map((f) => slugify(f.filename))));

    if (fs.existsSync(directUploadsPath)) {
      const filesInDirectUploadsPath = fs.readdirSync(directUploadsPath);
      for (const file of filesInDirectUploadsPath) {
        if (knownFiles.has(file)) continue;
        filesToDelete.push(path.resolve(directUploadsPath, file));
      }
    }

    // Clean orphaned source JSONs in custom-documents/ that no longer have a
    // workspace_documents row (deleted documents leave their JSON behind).
    const customDocsDir = path.join(
      storageRoot,
      "documents",
      "custom-documents"
    );
    const dbDocpaths = new Set(
      (await Document.where({})).map((d) => d.docpath)
    );
    if (fs.existsSync(customDocsDir)) {
      for (const file of fs.readdirSync(customDocsDir)) {
        if (!file.endsWith(".json")) continue;
        const docpath = `custom-documents/${file}`;
        if (dbDocpaths.has(docpath)) continue;
        filesToDelete.push(path.join(customDocsDir, file));
      }
    }

    // Clean orphaned preserved originals in original-documents/ that no
    // workspace document references in metadata.originalFilePath.
    const originalsDir = path.join(storageRoot, "original-documents");
    const referencedOriginals = new Set();
    for (const d of await Document.where({})) {
      const meta = safeJsonParse(d.metadata, {}) || {};
      if (meta.originalFilePath) referencedOriginals.add(meta.originalFilePath);
    }
    if (fs.existsSync(originalsDir)) {
      for (const file of fs.readdirSync(originalsDir)) {
        const rel = `original-documents/${file}`;
        if (referencedOriginals.has(rel)) continue;
        filesToDelete.push(path.join(originalsDir, file));
      }
    }

    if (filesToDelete.length === 0) return; // No orphaned files to delete
    log(`Found ${filesToDelete.length} orphaned files to delete`);
    const { deletedCount, failedCount } = await batchDeleteFiles(filesToDelete);
    log(`Deleted ${deletedCount} orphaned files`);
    if (failedCount > 0) log(`Failed to delete ${failedCount} files`);
  } catch (e) {
    console.error(e);
    log(`errored with ${e.message}`);
  } finally {
    conclude();
  }
})();
