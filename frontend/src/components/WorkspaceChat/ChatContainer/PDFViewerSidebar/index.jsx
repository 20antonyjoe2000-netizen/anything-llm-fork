import { useState, useEffect } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import {
  X,
  CaretLeft,
  CaretRight,
  Download,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
} from "@phosphor-icons/react";
import WorkspaceDocuments from "@/models/workspaceDocuments";
import ChatSidebar, { usePDFViewerSidebar } from "../ChatSidebar";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

export default function PDFViewerSidebar() {
  const { sidebarOpen, pdfInfo, closeSidebar } = usePDFViewerSidebar();

  return (
    <ChatSidebar isOpen={sidebarOpen}>
      {sidebarOpen && pdfInfo && (
        <ViewerContent pdfInfo={pdfInfo} onClose={closeSidebar} />
      )}
    </ChatSidebar>
  );
}

function ViewerContent({ pdfInfo, onClose }) {
  const {
    workspaceDocId,
    workspaceSlug,
    pageNumber = 1,
    docTitle = "Document",
  } = pdfInfo || {};
  const [blobUrl, setBlobUrl] = useState(null);
  const [numPages, setNumPages] = useState(null);
  const [currentPage, setCurrentPage] = useState(pageNumber);
  const [scale, setScale] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!workspaceDocId || !workspaceSlug) {
      setError("No document selected");
      setLoading(false);
      return;
    }
    let abort = false;
    setLoading(true);
    setError(null);

    WorkspaceDocuments.download(workspaceSlug, workspaceDocId)
      .then((blob) => {
        if (abort) return;
        if (!blob) {
          setError("Unable to load document");
          setLoading(false);
          return;
        }
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        setBlobUrl(URL.createObjectURL(blob));
        setCurrentPage(Math.max(1, pageNumber));
        setLoading(false);
      })
      .catch((e) => {
        if (abort) return;
        setError(e.message || "Failed to load document");
        setLoading(false);
      });

    return () => {
      abort = true;
    };
  }, [workspaceDocId, workspaceSlug, pageNumber, retryCount]);

  const handleRetry = () => setRetryCount((c) => c + 1);

  function onLoadSuccess({ numPages: total }) {
    setNumPages(total);
  }

  function goToPage(n) {
    setCurrentPage(Math.max(1, Math.min(n, numPages || 1)));
  }

  function zoomIn() {
    setScale((s) => Math.min(s + 0.25, 3));
  }

  function zoomOut() {
    setScale((s) => Math.max(s - 0.25, 0.25));
  }

  async function handleDownload() {
    const blob = await WorkspaceDocuments.download(
      workspaceSlug,
      workspaceDocId
    );
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = docTitle || "document.pdf";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="h-full flex flex-col" style={{ background: "#f5f5f5" }}>
      <div
        className="flex items-center justify-between px-3 py-2 border-b flex-shrink-0"
        style={{ backgroundColor: "#fff", borderColor: "#e2e8f0" }}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            onClick={onClose}
            className="flex-shrink-0 p-1 rounded hover:bg-gray-100 transition-colors"
            title="Close viewer"
          >
            <X className="h-5 w-5" style={{ color: "#4b5563" }} />
          </button>
          <span
            className="text-xs font-semibold truncate"
            style={{ color: "#1f2a37" }}
          >
            {docTitle}
          </span>
        </div>
      </div>

      <div
        className="flex items-center justify-center gap-3 px-3 py-1.5 border-b flex-shrink-0"
        style={{ backgroundColor: "#fff", borderColor: "#e2e8f0" }}
      >
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => goToPage(currentPage - 1)}
            disabled={!numPages || currentPage <= 1}
            className="p-1 rounded hover:bg-gray-100 transition-colors disabled:opacity-30"
          >
            <CaretLeft className="h-4 w-4" style={{ color: "#4b5563" }} />
          </button>
          <span className="text-xs font-medium" style={{ color: "#4b5563" }}>
            {currentPage}
            {numPages ? ` / ${numPages}` : ""}
          </span>
          <button
            onClick={() => goToPage(currentPage + 1)}
            disabled={!numPages || currentPage >= numPages}
            className="p-1 rounded hover:bg-gray-100 transition-colors disabled:opacity-30"
          >
            <CaretRight className="h-4 w-4" style={{ color: "#4b5563" }} />
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={zoomOut}
            disabled={scale <= 0.25}
            className="p-1 rounded hover:bg-gray-100 transition-colors disabled:opacity-30"
          >
            <MagnifyingGlassMinus
              className="h-4 w-4"
              style={{ color: "#4b5563" }}
            />
          </button>
          <span className="text-xs font-medium" style={{ color: "#4b5563" }}>
            {Math.round(scale * 100)}%
          </span>
          <button
            onClick={zoomIn}
            disabled={scale >= 3}
            className="p-1 rounded hover:bg-gray-100 transition-colors disabled:opacity-30"
          >
            <MagnifyingGlassPlus
              className="h-4 w-4"
              style={{ color: "#4b5563" }}
            />
          </button>
        </div>
        {workspaceDocId && (
          <button
            onClick={handleDownload}
            className="p-1 rounded hover:bg-gray-100 transition-colors"
            title="Download PDF"
          >
            <Download className="h-4 w-4" style={{ color: "#4b5563" }} />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto flex flex-col items-center py-4 px-2">
        {loading && (
          <div className="flex items-center justify-center w-full py-12">
            <div className="flex flex-col items-center gap-2">
              <div
                className="h-8 w-8 rounded-full border-2 animate-spin"
                style={{
                  borderColor: "#e2e8f0",
                  borderTopColor: "#003087",
                }}
              />
              <p className="text-xs" style={{ color: "#6b7280" }}>
                Loading document...
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="flex flex-col items-center justify-center w-full px-6 py-12 text-center">
            <p className="text-sm font-medium" style={{ color: "#dc2626" }}>
              {error}
            </p>
            <button
              type="button"
              onClick={handleRetry}
              className="mt-3 text-xs font-semibold px-3 py-1.5 rounded-lg"
              style={{ backgroundColor: "#003087", color: "#fff" }}
            >
              Retry
            </button>
          </div>
        )}

        {blobUrl && !loading && !error && (
          <Document
            file={blobUrl}
            onLoadSuccess={onLoadSuccess}
            onLoadError={(e) =>
              setError(
                typeof e === "string"
                  ? e
                  : e?.message || "Failed to render document"
              )
            }
          >
            <Page
              pageNumber={currentPage}
              scale={scale}
              className="shadow-md rounded-sm"
              renderTextLayer={true}
              renderAnnotationLayer={true}
            />
          </Document>
        )}
      </div>
    </div>
  );
}
