import { useMemo } from "react";
import {
  parseChunkSource,
  SourceTypeCircle,
  getCustomImage,
} from "../../ChatHistory/Citation";
import { useTranslation } from "react-i18next";
import { usePDFViewerSidebar } from "../../ChatSidebar";
import { FileText } from "@phosphor-icons/react";

export default function SourceItem({
  source,
  onClick,
  focusedCitation,
  onCitationFocus,
}) {
  const { t } = useTranslation();
  const { openPDFViewer } = usePDFViewerSidebar();
  const info = parseChunkSource(source);
  const customImage = getCustomImage(info?.icon);
  const subtitle = info?.isUrl ? info?.text : t("chat_window.document");
  const pageNumber =
    source.pageNumber || source.chunks?.[0]?.pageNumber || null;

  // Determine which chunk is currently focused (if any)
  const focusedChunk = useMemo(() => {
    if (!focusedCitation?.sourceId || !source.chunks) return null;
    return source.chunks.find((c) => c.id === focusedCitation.sourceId) || null;
  }, [focusedCitation, source.chunks]);

  const hasMultipleChunks = source.chunks?.length > 1;

  const handleOpenPDF = (e, chunk) => {
    e.stopPropagation();
    const target = chunk || focusedChunk || source.chunks?.[0];
    if (!target) return;
    openPDFViewer({
      workspaceDocId: source.workspaceDocId,
      workspaceSlug: source.workspaceSlug,
      pageNumber: target.pageNumber || 1,
      docTitle: source.title,
    });
  };

  return (
    <div
      className={`flex flex-col gap-1 w-full rounded-lg p-2 transition-colors ${
        focusedChunk ? "bg-white/5 light:bg-black/5" : ""
      }`}
      data-source-title={source.title}
    >
      <button
        type="button"
        onClick={onClick}
        className="flex flex-col gap-[2px] items-start w-full text-left hover:opacity-75 transition-opacity"
      >
        <div className="flex gap-[6px] items-start w-full">
          <SourceTypeCircle
            type={info.icon}
            size={16}
            iconSize={10}
            url={info.href}
            customImage={customImage}
          />
          <p className="flex-1 font-medium text-sm text-white light:text-slate-900 leading-[15px] truncate">
            {source.title}
          </p>
        </div>
        <div className="flex flex-col gap-[2px] pl-[22px] text-[10px] text-zinc-400 light:text-slate-500 leading-[14px]">
          <p>{subtitle}</p>
          {pageNumber && <p>Page {pageNumber}</p>}
          <p>{t("chat_window.source_count", { count: source.references })}</p>
        </div>
      </button>

      {/* Inner evidence items */}
      {hasMultipleChunks &&
        source.chunks.map((chunk) => {
          const isFocused = focusedChunk && focusedChunk.id === chunk.id;
          return (
            <div
              key={chunk.id}
              className={`flex items-center gap-2 pl-[22px] pr-2 py-1 rounded text-[10px] transition-colors cursor-pointer ${
                isFocused ? "bg-[rgba(254,207,86,0.2)]" : "hover:bg-white/5"
              }`}
              data-source-chunk-id={chunk.id}
              data-citation-index={chunk.citationIndex}
              onClick={(e) => {
                e.stopPropagation();
                onCitationFocus?.(chunk.id);
                onClick?.();
              }}
            >
              <span
                className="font-semibold whitespace-nowrap"
                style={{ color: "#fecf56" }}
              >
                [{chunk.citationIndex}]
              </span>
              <span className="text-zinc-400 light:text-slate-500 truncate">
                {chunk.pageNumber ? `Page ${chunk.pageNumber}` : ""}
              </span>
              {!hasMultipleChunks && chunk.citationIndex === 1 && (
                <span className="text-zinc-500 truncate">
                  {pageNumber ? `Page ${pageNumber}` : ""}
                </span>
              )}
              <button
                type="button"
                onClick={(e) => handleOpenPDF(e, chunk)}
                className="ml-auto flex-shrink-0 p-0.5 rounded hover:bg-white/10 transition-colors"
                title={
                  chunk.pageNumber
                    ? `Open ${source.title} — Page ${chunk.pageNumber}`
                    : `Open ${source.title}`
                }
                style={{ color: "#9ca3af" }}
              >
                <FileText className="h-3 w-3" />
              </button>
            </div>
          );
        })}

      {/* Open PDF button (single-chunk) */}
      {!hasMultipleChunks && (
        <button
          type="button"
          onClick={(e) => handleOpenPDF(e, source.chunks?.[0])}
          className="flex items-center gap-1.5 pl-[22px] mt-0.5 text-[10px] font-semibold hover:opacity-75 transition-opacity"
          style={{ color: "#fecf56" }}
        >
          <FileText className="h-3 w-3" />
          <span>Open PDF</span>
        </button>
      )}
    </div>
  );
}
