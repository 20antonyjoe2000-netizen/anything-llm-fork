import { useEffect, useState, useCallback, useRef } from "react";
import Sidebar from "@/components/SettingsSidebar";
import { isMobile } from "react-device-detect";
import {
  CloudArrowUp,
  Trash,
  Download,
  CheckCircle,
  CircleNotch,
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

export default function DocumentsSettings() {
  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState([]);
  const [processorOnline, setProcessorOnline] = useState(false);
  const [files, setFiles] = useState([]);
  const [progressItems, setProgressItems] = useState({});
  const activeUploads = useRef(0);

  const fetchDocuments = useCallback(async () => {
    const ws = await Workspace.bySlug(GLOBAL_WORKSPACE_SLUG);
    if (ws?.documents) {
      setDocuments(ws.documents);
    }
    setLoading(false);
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

  const finishUpload = useCallback(
    (uid) => {
      activeUploads.current--;
      if (activeUploads.current === 0) {
        fetchDocuments();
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
        finishUpload(item.uid);
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText);
          if (xhr.status >= 200 && xhr.status < 300 && data.success !== false) {
            handleDone({ status: "complete" });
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
      const newAccepted = acceptedFiles.map((file) => ({ uid: v4(), file }));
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
    [beginUpload]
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
    a.download = filename || "document";
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const { getRootProps, getInputProps } = useDropzone({
    onDrop,
    disabled: !processorOnline,
  });

  const hasActiveUploads =
    activeUploads.current > 0 ||
    Object.values(progressItems).some(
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
                  />
                ))}
              </div>
            )}
          </div>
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

function DocumentRow({ doc, onDelete, onDownload }) {
  const [deleting, setDeleting] = useState(false);
  const filename = doc.filename || doc.title || "Untitled";
  const ext = doc.extension || filename.split(".").pop() || "";
  const hasOriginal = doc.hasOriginal ?? true;

  return (
    <div className="flex items-center gap-x-3 p-3 rounded-lg bg-theme-bg-primary border border-theme-modal-border">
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
