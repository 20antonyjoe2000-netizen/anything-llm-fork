import { useState } from "react";
import {
  FileText,
  DownloadSimple,
  Eye,
  CheckCircle,
  Warning,
  CaretDown,
  CaretUp,
} from "@phosphor-icons/react";
import DocumentTypeBadge from "./DocumentTypeBadge";
import InstructionChain from "./InstructionChain";
import { useTranslation } from "react-i18next";

function formatDate(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export default function DocumentRow({
  doc,
  onDownload,
  downloadingId,
  onView,
  focusedDocId,
  chainData,
  getDocById,
  onFocusNavigate,
}) {
  const { t } = useTranslation();
  const [chainExpanded, setChainExpanded] = useState(false);

  const hasMetadata =
    doc.documentType !== "other" ||
    doc.department ||
    doc.documentNumber ||
    doc.issueDate;

  const hasSupersessionMeta =
    doc.documentType === "circular" &&
    (doc.supersedesDocId || doc.isSuperseded || doc.effectiveDate);

  const isCircular = doc.documentType === "circular";
  const isFocused = doc.docId === focusedDocId;

  function resolveLinkedDoc(docId) {
    if (!docId || !getDocById) return null;
    return getDocById[docId] || null;
  }

  function renderSupersedesLink() {
    if (!isCircular || !doc.supersedesDocId) return null;
    const target = resolveLinkedDoc(doc.supersedesDocId);
    if (!target) return null;
    return (
      <button
        type="button"
        onClick={() => onFocusNavigate?.(doc.supersedesDocId)}
        className="text-xs font-medium hover:underline"
        style={{ color: "#003087" }}
      >
        {t("knowledge.supersedes")}: {target.documentNumber || target.title}
      </button>
    );
  }

  function renderSupersededByLink() {
    if (!isCircular || !doc.isSuperseded || !doc.supersededByDocIds?.length)
      return null;

    if (doc.supersededByDocIds.length === 1) {
      const target = resolveLinkedDoc(doc.supersededByDocIds[0]);
      if (!target) return null;
      return (
        <button
          type="button"
          onClick={() => onFocusNavigate?.(doc.supersededByDocIds[0])}
          className="text-xs font-medium hover:underline"
          style={{ color: "#d97706" }}
        >
          {t("knowledge.supersededBy")}: {target.documentNumber || target.title}
        </button>
      );
    }

    return (
      <span className="text-xs" style={{ color: "#d97706" }}>
        {t("knowledge.multipleSuperseding")}
      </span>
    );
  }

  function renderStatusBadge() {
    if (!isCircular || !doc.displayStatus) return null;
    if (doc.displayStatus === "CURRENT") {
      return (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase"
          style={{
            backgroundColor: "rgba(22,163,74,0.08)",
            color: "#16a34a",
          }}
        >
          <CheckCircle size={12} weight="fill" />
          {t("knowledge.current")}
        </span>
      );
    }
    if (doc.displayStatus === "SUPERSEDED") {
      return (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase"
          style={{
            backgroundColor: "rgba(217,119,6,0.08)",
            color: "#d97706",
          }}
        >
          <Warning size={12} weight="fill" />
          {t("knowledge.superseded")}
        </span>
      );
    }
    return null;
  }

  const showInstructionHistory = isCircular && chainData?.chain?.length >= 2;

  return (
    <li
      id={`doc-row-${doc.docId}`}
      className={`flex flex-col gap-1 bg-white rounded-xl px-4 py-4 border transition-all duration-200 ${
        isFocused ? "ring-2 ring-[#003087] ring-offset-2" : ""
      }`}
      style={{ borderColor: "#eef1f6" }}
    >
      <div className="flex items-center gap-4">
        <div
          className="flex items-center justify-center h-11 w-11 rounded-lg flex-shrink-0"
          style={{ backgroundColor: "rgba(0,48,135,0.08)" }}
        >
          <FileText className="h-5 w-5" style={{ color: "#003087" }} />
        </div>

        <div className="min-w-0 flex-1">
          <p
            className="text-sm font-semibold truncate"
            style={{ color: "#1f2a37" }}
            title={doc.title}
          >
            {doc.title || doc.filename}
          </p>

          {(hasMetadata || hasSupersessionMeta) && (
            <p
              className="text-xs mt-1 flex flex-wrap items-center gap-x-2 gap-y-1"
              style={{ color: "#6b7280" }}
            >
              {doc.documentType !== "other" && (
                <DocumentTypeBadge type={doc.documentType} />
              )}
              {renderStatusBadge()}
              {doc.documentNumber && (
                <span style={{ color: "#4b5563" }}>{doc.documentNumber}</span>
              )}
              {doc.department && <span>{doc.department}</span>}
              {doc.issueDate && <span>{formatDate(doc.issueDate)}</span>}
              {doc.effectiveDate && (
                <span>
                  {t("knowledge.effectiveDate")}:{" "}
                  {formatDate(doc.effectiveDate)}
                </span>
              )}
              {doc.wordCount > 0 && (
                <span>{doc.wordCount.toLocaleString()} words</span>
              )}
              {doc.originalSize > 0 && (
                <span>{formatBytes(doc.originalSize)}</span>
              )}
            </p>
          )}

          {!hasMetadata && !hasSupersessionMeta && doc.wordCount > 0 && (
            <p className="text-xs mt-1" style={{ color: "#6b7280" }}>
              {doc.wordCount.toLocaleString()} words
              {doc.originalSize > 0 && (
                <> &bull; {formatBytes(doc.originalSize)}</>
              )}
            </p>
          )}

          {isCircular && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
              {renderSupersedesLink()}
              {renderSupersededByLink()}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {onView && doc.hasOriginal && (
            <button
              type="button"
              onClick={() => onView(doc)}
              className="flex items-center gap-x-2 h-9 px-3 rounded-lg text-xs font-semibold transition-all duration-200"
              style={{ backgroundColor: "#eef1f6", color: "#1f2a37" }}
              aria-label="View"
            >
              <Eye className="h-4 w-4" />
              <span className="hidden sm:inline">View</span>
            </button>
          )}
          <button
            type="button"
            disabled={!doc.hasOriginal || downloadingId === doc.docId}
            onClick={() => onDownload?.(doc.docId, doc.filename || doc.title)}
            className="flex items-center gap-x-2 h-9 px-3 rounded-lg text-xs font-semibold transition-all duration-200 flex-shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ backgroundColor: "#fecf56", color: "#1f2a37" }}
            aria-label="Download"
          >
            <DownloadSimple className="h-4 w-4" />
            <span className="hidden sm:inline">
              {t("knowledge.download") || "Download"}
            </span>
          </button>
        </div>
      </div>

      {showInstructionHistory && (
        <div className="mt-1 pl-[3.25rem]">
          <button
            type="button"
            onClick={() => setChainExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
            style={{ color: "#6b7280" }}
          >
            {chainExpanded
              ? t("knowledge.instructionHistoryHide")
              : t("knowledge.instructionHistory")}
            {chainExpanded ? <CaretUp size={12} /> : <CaretDown size={12} />}
          </button>

          {chainExpanded && (
            <InstructionChain
              chainDocs={chainData.chain}
              ambiguous={chainData.ambiguous}
              currentDocId={doc.docId}
              onFocusNavigate={onFocusNavigate}
            />
          )}
        </div>
      )}
    </li>
  );
}
