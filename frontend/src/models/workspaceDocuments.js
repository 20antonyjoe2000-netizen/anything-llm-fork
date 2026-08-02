import { API_BASE } from "@/utils/constants";
import { baseHeaders } from "@/utils/request";

const WorkspaceDocuments = {
  /**
   * List all documents pinned to a workspace, with metadata required to
   * render download UIs (title, extension, hasOriginal, originalSize).
   * @param {string} workspaceSlug
   * @returns {Promise<Array<{
   *   docId: string,
   *   title: string,
   *   filename: string,
   *   extension: string,
   *   wordCount: number,
   *   tokenCountEstimate: number,
   *   hasOriginal: boolean,
   *   originalSize: number|null,
   *   pinned: boolean,
   *   createdAt: string
   * }>>}
   */
  list: async function (workspaceSlug) {
    return await fetch(
      `${API_BASE}/workspace/${encodeURIComponent(workspaceSlug)}/documents`,
      { headers: baseHeaders() }
    )
      .then((res) => {
        if (!res.ok) throw new Error("Failed to list workspace documents");
        return res.json();
      })
      .then(({ documents = [] }) => documents)
      .catch((e) => {
        console.error("List workspace documents failed:", e);
        return [];
      });
  },

  /**
   * Ask the server to suggest library metadata (documentType, department,
   * documentNumber, issueDate) by analyzing the first pages of the document.
   * @param {string} workspaceSlug
   * @param {string} docId
   * @returns {Promise<{documentType:string, department:string, documentNumber:string, issueDate:string, source:string}|null>}
   */
  suggestMetadata: async function (workspaceSlug, docId) {
    return await fetch(
      `${API_BASE}/workspace/${encodeURIComponent(
        workspaceSlug
      )}/documents/${encodeURIComponent(docId)}/suggest-metadata`,
      {
        method: "POST",
        headers: baseHeaders(),
      }
    )
      .then((res) => {
        if (!res.ok) throw new Error("Failed to suggest metadata");
        return res.json();
      })
      .catch((e) => {
        console.error("Suggest metadata failed:", e);
        return null;
      });
  },

  /**
   * Download the original uploaded file for a workspace document.
   * @param {string} workspaceSlug
   * @param {string} docId
   * @returns {Promise<Blob|null>}
   */
  download: async function (workspaceSlug, docId) {
    return await fetch(
      `${API_BASE}/workspace/${encodeURIComponent(
        workspaceSlug
      )}/documents/${encodeURIComponent(docId)}/download`,
      { headers: baseHeaders() }
    )
      .then((res) => {
        if (!res.ok) throw new Error("Failed to download document");
        return res.blob();
      })
      .catch((e) => {
        console.error("Document download failed:", e);
        return null;
      });
  },
};

export default WorkspaceDocuments;
