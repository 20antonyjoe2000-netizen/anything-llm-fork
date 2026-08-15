import { useMemo, useState } from "react";
import { isMobile } from "react-device-detect";
import { useTranslation } from "react-i18next";
import {
  X,
  DownloadSimple,
  CircleNotch,
  MagnifyingGlass,
} from "@phosphor-icons/react";
import { saveAs } from "file-saver";
import ChatSidebar, { useDocumentsSidebar } from "../ChatSidebar";
import WorkspaceDocuments from "@/models/workspaceDocuments";
import { humanFileSize } from "@/utils/numbers";

export { useDocumentsSidebar } from "../ChatSidebar";

/**
 * Right-side chat panel that lists all documents pinned to the current
 * workspace and lets the user download the ones whose original file has
 * been preserved on disk. Mirrors the SourcesSidebar layout pattern.
 *
 * The document list is supplied via the sidebar context (set by the
 * DocumentsRow trigger in the chat settings menu). Re-opening the panel
 * via the trigger re-fetches the list, so newly uploaded documents show
 * up without a full page reload.
 */
export default function DocumentsSidebar({ workspace }) {
  const { documents, sidebarOpen, closeSidebar } = useDocumentsSidebar();
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [downloadingId, setDownloadingId] = useState(null);

  const filtered = useMemo(() => {
    if (!documents) return [];
    const q = query.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter((d) => (d.title || "").toLowerCase().includes(q));
  }, [documents, query]);

  async function handleDownload(doc) {
    if (downloadingId) return;
    if (!doc.hasOriginal) return;
    setDownloadingId(doc.docId);
    try {
      const blob = await WorkspaceDocuments.download(workspace.slug, doc.docId);
      if (!blob) throw new Error("Download failed");
      saveAs(blob, doc.title || "document");
    } catch (e) {
      console.error("DocumentsSidebar download failed:", e);
    } finally {
      setDownloadingId(null);
    }
  }

  if (isMobile) {
    // For mobile, fall back to a simple non-animated panel so we don't have
    // to mirror the MobileCitationModal affordance here. This keeps the
    // implementation focused; can be upgraded later if needed.
    if (!sidebarOpen) return null;
    return (
      <div className="fixed inset-0 z-50 bg-black/60 flex justify-end">
        <div className="w-full max-w-sm h-full bg-zinc-900 light:bg-white p-4 overflow-y-auto">
          <DocumentsPanel
            title={t("chat_window.documents")}
            documents={filtered}
            query={query}
            setQuery={setQuery}
            downloadingId={downloadingId}
            onDownload={handleDownload}
            onClose={closeSidebar}
          />
        </div>
      </div>
    );
  }

  return (
    <ChatSidebar isOpen={sidebarOpen}>
      <div
        className="ml-4 w-[350px] bg-zinc-900 light:bg-white light:border-2 light:border-slate-300 md:rounded-[16px] p-4 flex flex-col gap-3 overflow-hidden mt-[72px]"
        style={{ maxHeight: "calc(100% - 88px)" }}
      >
        <DocumentsPanel
          title={t("chat_window.documents")}
          documents={filtered}
          query={query}
          setQuery={setQuery}
          downloadingId={downloadingId}
          onDownload={handleDownload}
          onClose={closeSidebar}
        />
      </div>
    </ChatSidebar>
  );
}

function DocumentsPanel({
  title,
  documents,
  query,
  setQuery,
  downloadingId,
  onDownload,
  onClose,
}) {
  return (
    <>
      <div className="flex items-start justify-between">
        <p className="font-medium text-base leading-6 text-white light:text-slate-900">
          {title || "Workspace Documents"}
        </p>
        <button
          onClick={onClose}
          type="button"
          className="text-white/60 light:text-slate-400 hover:text-white light:hover:text-slate-900 transition-colors border-none bg-transparent cursor-pointer"
        >
          <X size={16} weight="bold" />
        </button>
      </div>
      <div className="relative">
        <MagnifyingGlass
          size={14}
          className="absolute left-2 top-1/2 -translate-y-1/2 text-zinc-500 light:text-slate-400 pointer-events-none"
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter documents..."
          className="w-full pl-7 pr-2 py-1.5 rounded-md text-sm bg-zinc-800 light:bg-slate-100 text-white light:text-slate-900 border border-zinc-700 light:border-slate-300 focus:outline-none focus:border-blue-500"
        />
      </div>
      <div className="flex flex-col gap-2 overflow-y-auto no-scroll">
        {documents.length === 0 ? (
          <p className="text-sm text-zinc-500 light:text-slate-500 px-1">
            No documents in this workspace.
          </p>
        ) : (
          documents.map((doc) => (
            <DocumentRow
              key={doc.docId}
              doc={doc}
              downloading={downloadingId === doc.docId}
              onDownload={() => onDownload(doc)}
            />
          ))
        )}
      </div>
    </>
  );
}

function DocumentRow({ doc, downloading, onDownload }) {
  const { badge, badgeBg, badgeText, fileType } = getDisplayInfo(doc);
  const disabled = !doc.hasOriginal || downloading;
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 bg-zinc-800/60 light:bg-slate-100">
      <div className="flex items-center gap-2 min-w-0">
        <div
          className={`${badgeBg} ${badgeText} rounded-md flex items-center justify-center flex-shrink-0 h-[34px] w-[34px] text-[10px] font-bold`}
        >
          {badge}
        </div>
        <div className="flex flex-col min-w-0">
          <p className="text-sm text-white light:text-slate-900 truncate leading-snug">
            {doc.title || "Untitled"}
          </p>
          <p className="text-xs text-zinc-400 light:text-slate-500 leading-snug">
            {humanFileSize(doc.originalSize || 0, true, 1)}
            {doc.originalSize && fileType ? " · " : ""}
            {fileType}
            {!doc.hasOriginal && " · original not available"}
          </p>
        </div>
      </div>
      <button
        onClick={onDownload}
        disabled={disabled}
        title={
          doc.hasOriginal
            ? "Download original file"
            : "Original file not available for this document"
        }
        className="flex items-center justify-center h-[34px] w-[34px] rounded-md border border-zinc-600 light:border-slate-300 hover:bg-zinc-700 light:hover:bg-slate-200 transition-colors text-white light:text-slate-800 disabled:opacity-40 disabled:cursor-not-allowed flex-shrink-0"
      >
        {downloading ? (
          <CircleNotch size={14} weight="bold" className="animate-spin" />
        ) : (
          <DownloadSimple size={14} weight="bold" />
        )}
      </button>
    </div>
  );
}

/**
 * Local copy of FileDownloadCard's display-info helper, scoped to the
 * document title + extension we get from the workspace-documents endpoint.
 */
function getDisplayInfo(doc) {
  const extension = (
    doc.extension ||
    doc.title?.split(".").pop() ||
    ""
  ).toLowerCase();
  switch (extension) {
    case "pdf":
      return {
        badge: "PDF",
        badgeBg: "bg-red-100",
        badgeText: "text-red-700",
        fileType: "PDF Document",
      };
    case "doc":
    case "docx":
      return {
        badge: "DOC",
        badgeBg: "bg-blue-100",
        badgeText: "text-blue-700",
        fileType: "Word Document",
      };
    case "xls":
    case "xlsx":
      return {
        badge: "XLS",
        badgeBg: "bg-green-100",
        badgeText: "text-green-700",
        fileType: "Spreadsheet",
      };
    case "csv":
      return {
        badge: "CSV",
        badgeBg: "bg-green-100",
        badgeText: "text-green-700",
        fileType: "Spreadsheet",
      };
    case "ppt":
    case "pptx":
      return {
        badge: "PPT",
        badgeBg: "bg-orange-100",
        badgeText: "text-orange-700",
        fileType: "PowerPoint",
      };
    default:
      return {
        badge: extension.toUpperCase().slice(0, 4) || "DOC",
        badgeBg: "bg-slate-200",
        badgeText: "text-slate-700",
        fileType: "Document",
      };
  }
}
