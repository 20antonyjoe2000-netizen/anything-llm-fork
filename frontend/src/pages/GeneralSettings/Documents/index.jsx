import { useEffect, useState, useCallback, useRef } from "react";
import Sidebar from "@/components/SettingsSidebar";
import { isMobile } from "react-device-detect";
import {
  CloudArrowUp,
  Trash,
  Download,
  CheckCircle,
  CircleNotch,
  PencilSimple,
} from "@phosphor-icons/react";
import Workspace from "@/models/workspace";
import WorkspaceDocuments from "@/models/workspaceDocuments";
import System from "@/models/system";
import { GLOBAL_WORKSPACE_SLUG, API_BASE } from "@/utils/constants";
import showToast from "@/utils/toast";
import { useDropzone } from "react-dropzone";
import { v4 } from "uuid";
import truncate from "truncate";
import { baseHeaders } from "@/utils/request";
import { humanFileSize } from "@/utils/numbers";
import { safeJsonParse } from "@/utils/request";

let embedSseAbort = null;

function connectEmbedProgress() {
  if (embedSseAbort) embedSseAbort.abort();
  embedSseAbort = new AbortController();
  const url = `${API_BASE}/workspace/${GLOBAL_WORKSPACE_SLUG}/embed-progress`;
  fetch(url, { headers: { ...baseHeaders() }, signal: embedSseAbort.signal })
    .then((response) => {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      function read() {
        reader
          .read()
          .then(({ done, value }) => {
            if (done) return;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";
            for (const line of lines) {
              if (line.startsWith("data:")) {
                const data = safeJsonParse(line.slice(5), null);
                if (data?.type === "chunk_progress") {
                  window.dispatchEvent(
                    new CustomEvent("embed-chunk-progress", {
                      detail: {
                        filename: data.filename,
                        chunksProcessed: data.chunksProcessed,
                        totalChunks: data.totalChunks,
                      },
                    })
                  );
                }
              }
            }
            read();
          })
          .catch(() => {});
      }
      read();
    })
    .catch(() => {});
}

function disconnectEmbedProgress() {
  if (embedSseAbort) {
    embedSseAbort.abort();
    embedSseAbort = null;
  }
}

const DOC_TYPES = [
  { value: "other", label: "Other" },
  { value: "circular", label: "Circular" },
  { value: "sop", label: "SOP" },
  { value: "cbs_manual", label: "CBS Manual" },
  { value: "form", label: "Form" },
];

export default function DocumentsSettings() {
  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState([]);
  const [processorOnline, setProcessorOnline] = useState(false);
  const [files, setFiles] = useState([]);
  const [progressItems, setProgressItems] = useState({});
  const [uploadMeta, setUploadMeta] = useState({
    documentType: "other",
    department: "",
    documentNumber: "",
    issueDate: "",
  });
  const [editingDoc, setEditingDoc] = useState(null);
  const [editingAutoSuggest, setEditingAutoSuggest] = useState(false);
  const [autoClassifyQueue, setAutoClassifyQueue] = useState([]);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkModel, setBulkModel] = useState({
    documentType: "",
    department: "",
  });
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const activeUploads = useRef(0);
  const documentsRef = useRef([]);

  const fetchDocuments = useCallback(async () => {
    const docs = await WorkspaceDocuments.list(GLOBAL_WORKSPACE_SLUG);
    documentsRef.current = docs;
    setDocuments(docs);
    setLoading(false);
    return docs;
  }, []);

  useEffect(() => {
    fetchDocuments();
    System.checkDocumentProcessorOnline().then(setProcessorOnline);
  }, [fetchDocuments]);

  const updateProgress = useCallback((uid, update) => {
    setProgressItems((prev) => ({
      ...prev,
      [uid]: { ...prev[uid], ...update },
    }));
  }, []);

  // Drain the auto-classify queue: open one EditMetadataModal at a time.
  // The next modal opens after the current one is saved or closed.
  useEffect(() => {
    if (editingDoc !== null) return;
    if (autoClassifyQueue.length === 0) return;
    const [nextDoc, ...rest] = autoClassifyQueue;
    setAutoClassifyQueue(rest);
    setEditingDoc(nextDoc);
    setEditingAutoSuggest(true);
  }, [autoClassifyQueue, editingDoc]);

  const pendingAutoClassify = useRef([]);

  const finishUpload = useCallback(
    (uid, location = null) => {
      activeUploads.current--;
      if (location) pendingAutoClassify.current.push(location);
      if (activeUploads.current === 0) {
        const locations = pendingAutoClassify.current;
        pendingAutoClassify.current = [];
        fetchDocuments().then((docs) => {
          const matched = (docs || []).filter((d) =>
            locations.includes(d.docpath)
          );
          if (matched.length > 0) {
            setAutoClassifyQueue((prev) => [...prev, ...matched]);
          }
        });
      }
      setTimeout(() => {
        setProgressItems((prev) => {
          const next = { ...prev };
          delete next[uid];
          return next;
        });
        setFiles((prev) => prev.filter((f) => f.uid !== uid));
      }, 4000);
    },
    [fetchDocuments]
  );

  const beginUpload = useCallback(
    (item) => {
      const xhr = new XMLHttpRequest();
      const formData = new FormData();
      formData.append("file", item.file, item.file.name);
      formData.append(
        "metadata",
        JSON.stringify({
          documentType: item.documentType || "other",
          department: item.department || "",
          documentNumber: item.documentNumber || "",
          issueDate: item.issueDate || "",
        })
      );
      let uploadPhaseDone = false;

      updateProgress(item.uid, {
        status: "uploading",
        progress: 0,
        startTime: Date.now(),
      });

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          updateProgress(item.uid, { progress: e.loaded / e.total });
        }
      };

      xhr.upload.onloadend = () => {
        if (!uploadPhaseDone && xhr.readyState < 4) {
          uploadPhaseDone = true;
          updateProgress(item.uid, { status: "processing" });
          connectEmbedProgress();
        }
      };

      const handleDone = (finalStatus, error) => {
        disconnectEmbedProgress();
        updateProgress(item.uid, finalStatus);
        if (error) {
          showToast(`Error uploading ${item.file.name}: ${error}`, "error");
        } else if (finalStatus.status === "complete") {
          showToast(`${item.file.name} uploaded and embedded`, "success");
        }
        finishUpload(item.uid, finalStatus.location);
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText);
          if (xhr.status >= 200 && xhr.status < 300 && data.success !== false) {
            handleDone({
              status: "complete",
              location: data?.document?.location || null,
            });
          } else {
            handleDone({ status: "failed" }, data.error || "Upload failed");
          }
        } catch {
          handleDone({ status: "failed" }, "Unexpected response");
        }
      };

      xhr.onerror = () => handleDone({ status: "failed" }, "Network error");
      xhr.ontimeout = () =>
        handleDone({ status: "failed" }, "Upload timed out");

      xhr.open(
        "POST",
        `${API_BASE}/workspace/${GLOBAL_WORKSPACE_SLUG}/upload-and-embed`
      );
      const headers = baseHeaders();
      Object.entries(headers).forEach(([key, val]) => {
        if (val != null) xhr.setRequestHeader(key, val);
      });
      xhr.timeout = 600_000;
      xhr.send(formData);
    },
    [finishUpload, updateProgress]
  );

  const onDrop = useCallback(
    (acceptedFiles, rejections) => {
      const currentMeta = { ...uploadMeta };
      const newAccepted = acceptedFiles.map((file) => ({
        uid: v4(),
        file,
        documentType: currentMeta.documentType,
        department: currentMeta.department,
        documentNumber: currentMeta.documentNumber,
        issueDate: currentMeta.issueDate,
      }));
      const newRejected = rejections.map((file) => ({
        uid: v4(),
        file: file.file,
        rejected: true,
        reason: file.errors[0]?.code,
      }));
      setFiles((prev) => [...prev, ...newAccepted, ...newRejected]);
      activeUploads.current += newAccepted.length;
      newAccepted.forEach((item) => beginUpload(item));
    },
    [beginUpload, uploadMeta]
  );

  const handleDelete = useCallback(async (docpath, filename) => {
    if (
      !confirm(
        `Delete "${filename}"? This will remove it from the document pool.`
      )
    )
      return;
    try {
      const { message } = await Workspace.modifyEmbeddings(
        GLOBAL_WORKSPACE_SLUG,
        { deletes: [docpath] }
      );
      if (message) {
        showToast(`Error deleting: ${message}`, "error");
      } else {
        showToast(`${filename} deleted`, "success");
        setDocuments((prev) => prev.filter((d) => d.docpath !== docpath));
      }
    } catch (e) {
      showToast(`Error deleting: ${e.message}`, "error");
    }
  }, []);

  const handleDownload = useCallback(async (docId, filename) => {
    const blob = await WorkspaceDocuments.download(
      GLOBAL_WORKSPACE_SLUG,
      docId
    );
    if (!blob) {
      showToast("Download failed", "error");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = (filename || "document").replace(/\.json$/i, "");
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const { getRootProps, getInputProps } = useDropzone({
    onDrop,
    disabled: !processorOnline,
  });

  const hasActiveUploads = Object.values(progressItems).some(
    (p) => p.status !== "complete" && p.status !== "failed"
  );

  return (
    <div className="w-screen h-screen overflow-hidden bg-theme-bg-container flex">
      <Sidebar />
      <div
        style={{ height: isMobile ? "100%" : "calc(100% - 32px)" }}
        className="relative md:ml-[2px] md:mr-[16px] md:my-[16px] md:rounded-[16px] bg-theme-bg-secondary w-full h-full overflow-y-scroll p-4 md:p-0"
      >
        <div className="flex flex-col w-full px-1 md:pl-6 md:pr-[50px] md:py-6 py-16">
          <div className="w-full flex flex-col gap-y-1 pb-6 border-white/10 border-b-2">
            <div className="items-center flex gap-x-4">
              <p className="text-lg leading-6 font-bold text-theme-text-primary">
                Documents
              </p>
            </div>
            <p className="text-xs leading-[18px] font-base text-theme-text-secondary mt-2">
              Upload PDFs and other documents to the shared pool. All chats will
              use these documents for context (RAG). Documents persist across
              chats — manage them here.
            </p>
          </div>

          <div className="mt-6">
            <div
              {...getRootProps()}
              className={`w-full max-w-[560px] border-dashed border-[2px] border-theme-modal-border light:border-[#686C6F] rounded-2xl bg-theme-bg-primary transition-colors duration-300 p-3 ${
                processorOnline
                  ? "light:bg-[#E0F2FE] cursor-pointer hover:bg-theme-bg-secondary light:hover:bg-transparent"
                  : "cursor-not-allowed"
              }`}
            >
              <input {...getInputProps()} />
              {processorOnline === false ? (
                <div className="flex flex-col items-center justify-center h-full">
                  <CloudArrowUp className="w-8 h-8 text-white/80 light:invert" />
                  <div className="text-white text-opacity-80 text-sm font-semibold py-1">
                    Document processor is offline
                  </div>
                </div>
              ) : hasActiveUploads ? (
                <div className="flex flex-col gap-2 max-h-[240px] overflow-y-auto no-scroll p-1">
                  {files.map((file) => (
                    <FileProgressRow
                      key={file.uid}
                      file={file}
                      progress={progressItems[file.uid]}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center">
                  <CloudArrowUp className="w-8 h-8 text-white/80 light:invert" />
                  <div className="text-white text-opacity-80 text-sm font-semibold py-1">
                    Click to upload or drag and drop
                  </div>
                  <div className="text-white text-opacity-60 text-xs font-medium py-1">
                    PDF, DOCX, TXT, MD, CSV, XLSX and more
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Upload classification metadata */}
          <div className="mt-4 w-full max-w-[560px]">
            <details className="group">
              <summary className="text-xs font-semibold text-theme-text-secondary cursor-pointer hover:text-theme-text-primary transition-colors">
                Document Classification (optional)
              </summary>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-theme-text-secondary mb-1">
                    Document Type
                  </label>
                  <select
                    value={uploadMeta.documentType}
                    onChange={(e) =>
                      setUploadMeta((p) => ({
                        ...p,
                        documentType: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-2 rounded-lg bg-theme-bg-primary border border-theme-modal-border text-xs text-theme-text-primary focus:outline-none"
                  >
                    {DOC_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-theme-text-secondary mb-1">
                    Department
                  </label>
                  <input
                    type="text"
                    value={uploadMeta.department}
                    onChange={(e) =>
                      setUploadMeta((p) => ({
                        ...p,
                        department: e.target.value,
                      }))
                    }
                    placeholder="e.g. Retail Banking"
                    className="w-full h-9 px-2 rounded-lg bg-theme-bg-primary border border-theme-modal-border text-xs text-theme-text-primary placeholder-theme-text-secondary focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-theme-text-secondary mb-1">
                    Document Number
                  </label>
                  <input
                    type="text"
                    value={uploadMeta.documentNumber}
                    onChange={(e) =>
                      setUploadMeta((p) => ({
                        ...p,
                        documentNumber: e.target.value,
                      }))
                    }
                    placeholder="e.g. CO/DBD/31/2026"
                    className="w-full h-9 px-2 rounded-lg bg-theme-bg-primary border border-theme-modal-border text-xs text-theme-text-primary placeholder-theme-text-secondary focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-theme-text-secondary mb-1">
                    Issue Date
                  </label>
                  <input
                    type="date"
                    value={uploadMeta.issueDate}
                    onChange={(e) =>
                      setUploadMeta((p) => ({
                        ...p,
                        issueDate: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-2 rounded-lg bg-theme-bg-primary border border-theme-modal-border text-xs text-theme-text-primary focus:outline-none"
                  />
                </div>
              </div>
            </details>
          </div>

          <div className="mt-8 w-full max-w-[560px]">
            <div className="flex items-center justify-between pb-3">
              <p className="text-sm font-semibold text-theme-text-primary">
                Document Pool ({documents.length})
              </p>
            </div>

            {loading ? (
              <div className="text-white/60 text-sm">Loading...</div>
            ) : documents.length === 0 ? (
              <div className="text-white/60 text-sm">
                No documents uploaded yet. Upload files above to add them to the
                shared pool.
              </div>
            ) : (
              <div className="flex flex-col gap-y-2">
                {documents.map((doc) => (
                  <DocumentRow
                    key={doc.docId}
                    doc={doc}
                    onDelete={handleDelete}
                    onDownload={handleDownload}
                    onEdit={() => setEditingDoc(doc)}
                    selected={selectedIds.has(doc.docId)}
                    onToggleSelect={() =>
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(doc.docId)) next.delete(doc.docId);
                        else next.add(doc.docId);
                        return next;
                      })
                    }
                  />
                ))}
              </div>
            )}
          </div>

          {/* Bulk action bar */}
          {selectedIds.size > 1 && (
            <div className="mt-4 w-full max-w-[560px] p-3 rounded-lg bg-theme-bg-primary border border-theme-modal-border">
              <p className="text-xs font-semibold text-theme-text-primary mb-2">
                {selectedIds.size} documents selected
              </p>
              <div className="flex items-center gap-2 mb-2">
                <select
                  value={bulkModel.documentType}
                  onChange={(e) =>
                    setBulkModel((p) => ({
                      ...p,
                      documentType: e.target.value,
                    }))
                  }
                  className="flex-1 h-9 px-2 rounded-lg bg-theme-bg-secondary border border-theme-modal-border text-xs text-theme-text-primary focus:outline-none"
                >
                  <option value="">Document Type...</option>
                  {DOC_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={bulkModel.department}
                  onChange={(e) =>
                    setBulkModel((p) => ({ ...p, department: e.target.value }))
                  }
                  placeholder="Department"
                  className="flex-1 h-9 px-2 rounded-lg bg-theme-bg-secondary border border-theme-modal-border text-xs text-theme-text-primary placeholder-theme-text-secondary focus:outline-none"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowBulkConfirm(true)}
                  className="h-8 px-3 rounded-lg text-xs font-semibold"
                  style={{ backgroundColor: "#fecf56", color: "#1f2a37" }}
                  disabled={!bulkModel.documentType && !bulkModel.department}
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds(new Set());
                    setBulkModel({ documentType: "", department: "" });
                  }}
                  className="h-8 px-3 rounded-lg text-xs font-semibold bg-transparent border border-theme-modal-border text-theme-text-secondary"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Bulk confirm modal */}
          {showBulkConfirm && (
            <BulkConfirmModal
              count={selectedIds.size}
              documentType={bulkModel.documentType}
              department={bulkModel.department}
              onConfirm={async () => {
                try {
                  const res = await fetch(
                    `${API_BASE}/workspace/${GLOBAL_WORKSPACE_SLUG}/documents/bulk-metadata`,
                    {
                      method: "PATCH",
                      headers: {
                        "Content-Type": "application/json",
                        ...baseHeaders(),
                      },
                      body: JSON.stringify({
                        docIds: [...selectedIds],
                        ...(bulkModel.documentType && {
                          documentType: bulkModel.documentType,
                        }),
                        ...(bulkModel.department && {
                          department: bulkModel.department,
                        }),
                      }),
                    }
                  );
                  if (!res.ok) throw new Error("Bulk update failed");
                  showToast(`Updated ${selectedIds.size} documents`, "success");
                  setSelectedIds(new Set());
                  setBulkModel({ documentType: "", department: "" });
                  setShowBulkConfirm(false);
                  fetchDocuments();
                } catch (e) {
                  showToast(`Bulk update failed: ${e.message}`, "error");
                }
              }}
              onCancel={() => setShowBulkConfirm(false)}
            />
          )}

          {/* Single document metadata editor modal */}
          {editingDoc && (
            <EditMetadataModal
              doc={editingDoc}
              allDocs={documents}
              autoSuggest={editingAutoSuggest}
              onClose={() => {
                setEditingDoc(null);
                setEditingAutoSuggest(false);
              }}
              onSaved={() => {
                setEditingDoc(null);
                setEditingAutoSuggest(false);
                fetchDocuments();
              }}
              DOC_TYPES={DOC_TYPES}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function FileProgressRow({ file, progress }) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [embedProgress, setEmbedProgress] = useState(null);

  useEffect(() => {
    if (!progress?.startTime) return;
    const timer = setInterval(() => {
      setElapsedMs(Date.now() - progress.startTime);
    }, 100);
    return () => clearInterval(timer);
  }, [progress?.startTime]);

  useEffect(() => {
    if (progress?.status !== "processing") return;
    const handler = (e) => {
      const { chunksProcessed, totalChunks } = e.detail;
      setEmbedProgress({ chunksProcessed, totalChunks });
    };
    window.addEventListener("embed-chunk-progress", handler);
    return () => window.removeEventListener("embed-chunk-progress", handler);
  }, [progress?.status]);

  if (!progress) {
    return (
      <div className="h-14 px-2 py-2 flex items-center gap-x-4 rounded-lg bg-zinc-800 light:bg-theme-bg-sidebar border border-white/20 shadow-md">
        <CircleNotch className="w-5 h-5 animate-spin text-white/60" />
        <p className="text-white text-xs">
          {truncate(file.file?.name || "", 30)}
        </p>
      </div>
    );
  }

  if (file.rejected) {
    return (
      <div className="h-14 px-2 py-2 flex items-center gap-x-4 rounded-lg bg-error/40">
        <div className="text-xs text-red-400 font-semibold flex-1 truncate">
          {truncate(file.file?.name || "", 30)}
        </div>
        <span className="text-xs text-red-300">
          {file.reason || "rejected"}
        </span>
      </div>
    );
  }

  if (progress.status === "failed") {
    return (
      <div className="h-14 px-2 py-2 flex items-center gap-x-4 rounded-lg bg-error/40">
        <div className="text-xs text-red-400 font-semibold flex-1 truncate">
          {truncate(file.file?.name || "", 30)}
        </div>
        <span className="text-xs text-red-300">
          {progress.error || "Failed"}
        </span>
      </div>
    );
  }

  if (progress.status === "complete") {
    return (
      <div className="h-14 px-2 py-2 flex items-center gap-x-4 rounded-lg bg-green-500/20 border border-green-500/30">
        <CheckCircle
          className="w-5 h-5 text-green-400 flex-shrink-0"
          weight="fill"
        />
        <div className="flex flex-col flex-1 min-w-0">
          <p className="text-white text-xs font-medium truncate">
            {truncate(file.file?.name || "", 30)}
          </p>
          <p className="text-green-300 text-xs">
            Uploaded · {humanFileSize(file.file?.size || 0)}
          </p>
        </div>
      </div>
    );
  }

  const pct = Math.round((progress.progress || 0) * 100);

  return (
    <div className="h-14 px-2 py-2 flex items-center gap-x-3 rounded-lg bg-zinc-800 light:bg-theme-bg-sidebar border border-white/20 shadow-md">
      <CircleNotch
        className={`w-5 h-5 flex-shrink-0 ${progress.status === "processing" ? "animate-spin text-blue-400" : "animate-spin text-blue-300"}`}
      />
      <div className="flex flex-col flex-1 min-w-0">
        <p className="text-white text-xs font-medium truncate">
          {truncate(file.file?.name || "", 30)}
        </p>
        <div className="flex items-center gap-x-2">
          <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                progress.status === "processing"
                  ? "bg-purple-400 animate-progress-indeterminate"
                  : "bg-blue-500"
              }`}
              style={
                progress.status === "processing"
                  ? undefined
                  : { width: `${pct}%` }
              }
            />
          </div>
          <span className="text-xs text-white/50 whitespace-nowrap">
            {progress.status === "uploading"
              ? `${pct}%`
              : embedProgress?.totalChunks
                ? `Embedding ${Math.round((embedProgress.chunksProcessed / embedProgress.totalChunks) * 100)}%`
                : `Processing... ${formatMs(elapsedMs)}`}
          </span>
        </div>
      </div>
    </div>
  );
}

function formatMs(ms) {
  if (ms < 1000) return `${ms}ms`;
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

function DocumentRow({
  doc,
  onDelete,
  onDownload,
  onEdit,
  selected,
  onToggleSelect,
}) {
  const [deleting, setDeleting] = useState(false);
  const filename = doc.title || doc.filename || "Untitled";
  const ext = doc.extension || filename.split(".").pop() || "";
  const hasOriginal = doc.hasOriginal ?? true;

  return (
    <div className="flex items-center gap-x-3 p-3 rounded-lg bg-theme-bg-primary border border-theme-modal-border">
      {onToggleSelect && (
        <input
          type="checkbox"
          checked={!!selected}
          onChange={onToggleSelect}
          className="flex-shrink-0 w-4 h-4 rounded border-theme-modal-border accent-primary-button"
        />
      )}
      <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-theme-bg-secondary flex items-center justify-center">
        <span className="text-xs font-bold text-theme-text-secondary uppercase">
          {ext.slice(0, 4)}
        </span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-theme-text-primary truncate">
          {truncate(filename, 45)}
        </p>
        <p className="text-xs text-theme-text-secondary">
          {doc.wordCount?.toLocaleString() || 0} words
          {doc.tokenCountEstimate
            ? ` · ${doc.tokenCountEstimate?.toLocaleString()} tokens`
            : ""}
        </p>
      </div>
      <div className="flex items-center gap-x-2 flex-shrink-0">
        {onEdit && (
          <button
            onClick={() => onEdit(doc)}
            className="p-1.5 rounded-lg hover:bg-theme-bg-secondary text-theme-text-secondary hover:text-theme-text-primary transition-colors"
            title="Edit classification"
          >
            <PencilSimple className="w-4 h-4" />
          </button>
        )}
        {hasOriginal && (
          <button
            onClick={() => onDownload(doc.docId, filename)}
            className="p-1.5 rounded-lg hover:bg-theme-bg-secondary text-theme-text-secondary hover:text-theme-text-primary transition-colors"
            title="Download original"
          >
            <Download className="w-4 h-4" />
          </button>
        )}
        <button
          onClick={async () => {
            setDeleting(true);
            await onDelete(doc.docpath, filename);
            setDeleting(false);
          }}
          disabled={deleting}
          className="p-1.5 rounded-lg hover:bg-red-500/20 text-theme-text-secondary hover:text-red-400 transition-colors disabled:opacity-50"
          title="Delete from pool"
        >
          <Trash className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function CircularSearchPicker({ circulars, onSelect }) {
  const [search, setSearch] = useState("");

  const filtered = circulars.filter((c) => {
    const q = search.toLowerCase();
    return (
      (c.documentNumber || "").toLowerCase().includes(q) ||
      (c.title || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="relative">
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search circular number or title..."
        className="w-full h-9 px-2 rounded-lg bg-theme-bg-secondary border border-theme-modal-border text-xs text-theme-text-primary placeholder-theme-text-secondary focus:outline-none"
      />
      {search && filtered.length > 0 && (
        <div className="absolute z-10 mt-1 w-full rounded-lg bg-theme-bg-primary border border-theme-modal-border shadow-lg max-h-48 overflow-y-auto">
          {filtered.map((c) => (
            <button
              key={c.docId}
              type="button"
              onClick={() => {
                onSelect(c.docId);
                setSearch("");
              }}
              className="w-full text-left px-3 py-2 text-xs hover:bg-theme-bg-secondary transition-colors"
            >
              <span className="font-medium text-theme-text-primary">
                {c.documentNumber || c.title}
              </span>
              {c.title && c.documentNumber && (
                <span className="block text-theme-text-secondary">
                  {c.title}
                </span>
              )}
              {c.issueDate && (
                <span className="block text-theme-text-secondary">
                  {new Date(c.issueDate).toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SelectedCircular({ docId, allDocs, onRemove }) {
  const target = allDocs.find((d) => d.docId === docId);
  if (!target) return null;

  return (
    <div className="flex items-center justify-between bg-theme-bg-secondary border border-theme-modal-border rounded-lg px-3 py-2">
      <div className="min-w-0 flex-1">
        <span className="text-xs font-medium text-theme-text-primary block truncate">
          {target.documentNumber || target.title}
        </span>
        {target.title && target.documentNumber && (
          <span className="text-[10px] text-theme-text-secondary block truncate">
            {target.title}
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={onRemove}
        className="ml-2 flex-shrink-0 text-theme-text-secondary hover:text-red-400 transition-colors text-sm leading-none"
      >
        ✕
      </button>
    </div>
  );
}

function EditMetadataModal({
  doc,
  allDocs,
  onClose,
  onSaved,
  DOC_TYPES,
  autoSuggest,
}) {
  const [form, setForm] = useState({
    documentType: doc.documentType || "other",
    department: doc.department || "",
    documentNumber: doc.documentNumber || "",
    issueDate: doc.issueDate || "",
    supersedesDocId: doc.supersedesDocId || null,
    effectiveDate: doc.effectiveDate || "",
    verifiedCurrent: doc.verifiedCurrent || false,
  });
  const [saving, setSaving] = useState(false);
  const [suggesting, setSuggesting] = useState(!!autoSuggest);
  const [suggestApplied, setSuggestApplied] = useState(false);
  const [suggestFailed, setSuggestFailed] = useState(false);
  const dirtyRef = useRef(new Set());

  const isCircular = form.documentType === "circular";

  // Fields the user already provided (upload-form metadata or a prior save)
  // must never be silently overwritten by auto-suggestion. Seed dirtyRef from
  // any non-default value already on the document.
  useEffect(() => {
    const provided = new Set();
    if (doc.documentType && doc.documentType !== "other")
      provided.add("documentType");
    if (doc.department) provided.add("department");
    if (doc.documentNumber) provided.add("documentNumber");
    if (doc.issueDate) provided.add("issueDate");
    dirtyRef.current = provided;
  }, [doc.docId]);

  // When auto-opened after upload, fetch LLM/regex suggestions and pre-fill
  // only the fields the user has not already provided or edited.
  useEffect(() => {
    if (!autoSuggest) return;
    let alive = true;
    WorkspaceDocuments.suggestMetadata(GLOBAL_WORKSPACE_SLUG, doc.docId)
      .then((res) => {
        if (!alive) return;
        setSuggesting(false);
        if (!res) {
          setSuggestFailed(true);
          return;
        }
        // Compute which fields would actually change BEFORE updating state so we
        // can decide whether to show the "auto-filled" banner correctly.
        const pending = {};
        if (!dirtyRef.current.has("documentType") && res.documentType)
          pending.documentType = res.documentType;
        if (!dirtyRef.current.has("department") && res.department)
          pending.department = res.department;
        if (!dirtyRef.current.has("documentNumber") && res.documentNumber)
          pending.documentNumber = res.documentNumber;
        if (!dirtyRef.current.has("issueDate") && res.issueDate)
          pending.issueDate = res.issueDate;

        if (Object.keys(pending).length > 0) {
          setForm((prev) => ({ ...prev, ...pending }));
          setSuggestApplied(true);
        }
      })
      .catch(() => {
        if (!alive) return;
        setSuggesting(false);
        setSuggestFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [autoSuggest, doc.docId]);

  const markDirty = (field) => dirtyRef.current.add(field);

  const circularCandidates = (allDocs || []).filter(
    (d) =>
      d.documentType === "circular" &&
      d.docId !== doc.docId &&
      d.docId !== form.supersedesDocId
  );

  const handleSave = async () => {
    setSaving(true);
    try {
      const toSend = {};
      if (form.documentType !== (doc.documentType || "other"))
        toSend.documentType = form.documentType;
      if (form.department !== (doc.department || ""))
        toSend.department = form.department;
      if (form.documentNumber !== (doc.documentNumber || ""))
        toSend.documentNumber = form.documentNumber;
      if (form.issueDate !== (doc.issueDate || ""))
        toSend.issueDate = form.issueDate;
      if (form.supersedesDocId !== (doc.supersedesDocId || null))
        toSend.supersedesDocId = form.supersedesDocId;
      if (form.effectiveDate !== (doc.effectiveDate || ""))
        toSend.effectiveDate = form.effectiveDate || null;
      if (form.verifiedCurrent !== (doc.verifiedCurrent || false))
        toSend.verifiedCurrent = form.verifiedCurrent;

      if (Object.keys(toSend).length === 0) {
        showToast("No changes made", "info");
        onClose();
        return;
      }

      const res = await fetch(
        `${API_BASE}/workspace/${GLOBAL_WORKSPACE_SLUG}/documents/${doc.docId}/metadata`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", ...baseHeaders() },
          body: JSON.stringify(toSend),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      showToast("Classification updated", "success");
      onSaved();
    } catch (e) {
      showToast(`Update failed: ${e.message}`, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-theme-bg-primary border border-theme-modal-border rounded-xl p-5 w-full max-w-md shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <p className="text-sm font-semibold text-theme-text-primary">
            Edit Classification
          </p>
          {suggesting && (
            <div className="flex items-center gap-1.5 text-xs text-theme-text-secondary">
              <CircleNotch className="w-3.5 h-3.5 animate-spin" />
              Extracting from document…
            </div>
          )}
        </div>
        {suggestApplied && (
          <div
            className="mb-3 text-xs rounded-lg px-3 py-2 flex items-start gap-2"
            style={{
              backgroundColor: "rgba(22,163,74,0.08)",
              color: "#16a34a",
            }}
          >
            <CheckCircle
              size={14}
              weight="fill"
              className="flex-shrink-0 mt-0.5"
            />
            <span>
              Auto-filled from the document (may use the configured LLM) —
              please verify and save.
            </span>
          </div>
        )}
        {suggestFailed && (
          <div
            className="mb-3 text-xs rounded-lg px-3 py-2"
            style={{
              backgroundColor: "rgba(217,119,6,0.08)",
              color: "#d97706",
            }}
          >
            Could not auto-extract metadata — please fill manually.
          </div>
        )}
        <div className="space-y-3">
          <div>
            <label className="block text-xs text-theme-text-secondary mb-1">
              Document Type
            </label>
            <select
              value={form.documentType}
              onChange={(e) => {
                markDirty("documentType");
                const newType = e.target.value;
                setForm((p) => ({
                  ...p,
                  documentType: newType,
                  supersedesDocId:
                    newType === "circular" ? p.supersedesDocId : null,
                  verifiedCurrent: false,
                }));
              }}
              className="w-full h-9 px-2 rounded-lg bg-theme-bg-secondary border border-theme-modal-border text-xs text-theme-text-primary focus:outline-none"
            >
              {DOC_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-theme-text-secondary mb-1">
              Department
            </label>
            <input
              type="text"
              value={form.department}
              onChange={(e) => {
                markDirty("department");
                setForm((p) => ({ ...p, department: e.target.value }));
              }}
              placeholder="e.g. Retail Banking"
              className="w-full h-9 px-2 rounded-lg bg-theme-bg-secondary border border-theme-modal-border text-xs text-theme-text-primary placeholder-theme-text-secondary focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-theme-text-secondary mb-1">
              Document Number
            </label>
            <input
              type="text"
              value={form.documentNumber}
              onChange={(e) => {
                markDirty("documentNumber");
                setForm((p) => ({ ...p, documentNumber: e.target.value }));
              }}
              placeholder="e.g. CO/DBD/31/2026"
              className="w-full h-9 px-2 rounded-lg bg-theme-bg-secondary border border-theme-modal-border text-xs text-theme-text-primary placeholder-theme-text-secondary focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-theme-text-secondary mb-1">
              Issue Date
            </label>
            <input
              type="date"
              value={form.issueDate}
              onChange={(e) => {
                markDirty("issueDate");
                setForm((p) => ({ ...p, issueDate: e.target.value }));
              }}
              className="w-full h-9 px-2 rounded-lg bg-theme-bg-secondary border border-theme-modal-border text-xs text-theme-text-primary focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-theme-text-secondary mb-1">
              Effective Date
            </label>
            <input
              type="date"
              value={form.effectiveDate}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  effectiveDate: e.target.value,
                }))
              }
              className="w-full h-9 px-2 rounded-lg bg-theme-bg-secondary border border-theme-modal-border text-xs text-theme-text-primary focus:outline-none"
            />
          </div>

          {isCircular && (
            <div className="border-t border-theme-modal-border pt-3 mt-4">
              <p className="text-xs font-semibold text-theme-text-primary mb-3">
                Supersession (Circular Only)
              </p>

              <div className="space-y-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.verifiedCurrent}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        verifiedCurrent: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 rounded accent-[#003087]"
                  />
                  <span className="text-xs text-theme-text-primary">
                    Verified as current instruction
                  </span>
                </label>

                <div>
                  <label className="block text-xs text-theme-text-secondary mb-1">
                    Supersedes
                  </label>
                  {form.supersedesDocId ? (
                    <SelectedCircular
                      docId={form.supersedesDocId}
                      allDocs={allDocs || []}
                      onRemove={() =>
                        setForm((p) => ({ ...p, supersedesDocId: null }))
                      }
                    />
                  ) : (
                    <CircularSearchPicker
                      circulars={circularCandidates}
                      onSelect={(docId) =>
                        setForm((p) => ({ ...p, supersedesDocId: docId }))
                      }
                    />
                  )}
                </div>

                {doc.isSuperseded && doc.supersededByDocIds?.length > 0 && (
                  <div>
                    <label className="block text-xs text-theme-text-secondary mb-1">
                      Superseded By (derived)
                    </label>
                    <div className="text-xs text-theme-text-secondary bg-theme-bg-secondary rounded-lg px-3 py-2">
                      {doc.supersededByDocIds
                        .map((sDocId) => {
                          const sDoc = (allDocs || []).find(
                            (d) => d.docId === sDocId
                          );
                          return sDoc
                            ? `${sDoc.documentNumber || sDoc.title}`
                            : sDocId;
                        })
                        .join(", ")}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="flex gap-2 mt-4">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex-1 h-8 rounded-lg text-xs font-semibold disabled:opacity-50"
            style={{ backgroundColor: "#fecf56", color: "#1f2a37" }}
          >
            {saving ? "Saving..." : "Save"}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex-1 h-8 rounded-lg text-xs font-semibold bg-transparent border border-theme-modal-border text-theme-text-secondary"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function BulkConfirmModal({
  count,
  documentType,
  department,
  onConfirm,
  onCancel,
}) {
  const label = [
    documentType &&
      `Type: ${DOC_TYPES.find((t) => t.value === documentType)?.label || documentType}`,
    department && `Department: ${department}`,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-theme-bg-primary border border-theme-modal-border rounded-xl p-5 w-full max-w-sm shadow-xl">
        <p className="text-sm font-semibold text-theme-text-primary mb-2">
          Update {count} documents?
        </p>
        <p className="text-xs text-theme-text-secondary mb-4">{label}</p>
        <p className="text-xs text-yellow-400 mb-4">
          This will change classification metadata only. Documents will not be
          re-embedded.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 h-8 rounded-lg text-xs font-semibold"
            style={{ backgroundColor: "#fecf56", color: "#1f2a37" }}
          >
            Apply
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 h-8 rounded-lg text-xs font-semibold bg-transparent border border-theme-modal-border text-theme-text-secondary"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

const STYLE_ID = "doc-upload-progress-style";

if (typeof document !== "undefined" && !document.getElementById(STYLE_ID)) {
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    @keyframes progress-indeterminate {
      0% { transform: translateX(-100%); }
      100% { transform: translateX(400%); }
    }
    .animate-progress-indeterminate {
      animation: progress-indeterminate 1.5s ease-in-out infinite;
      width: 30% !important;
    }
  `;
  document.head.appendChild(style);
}
