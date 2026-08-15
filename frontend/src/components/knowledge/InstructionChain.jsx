import { CheckCircle, Warning } from "@phosphor-icons/react";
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

export default function InstructionChain({
  chainDocs,
  ambiguous,
  currentDocId,
  onFocusNavigate,
}) {
  const { t } = useTranslation();

  if (!chainDocs?.length || chainDocs.length < 2) return null;

  if (ambiguous) {
    return (
      <div className="mt-2 pl-2">
        <p
          className="text-xs flex items-center gap-1"
          style={{ color: "#d97706" }}
        >
          <Warning size={12} weight="fill" />
          {t("knowledge.ambiguousChain")}
        </p>
      </div>
    );
  }

  return (
    <div
      className="ml-1 mt-2 pl-4 border-l-2"
      style={{ borderColor: "#e2e8f0" }}
    >
      {chainDocs.map((doc, i) => {
        const isCurrent = doc.docId === currentDocId;
        const isLast = i === chainDocs.length - 1;

        return (
          <div key={doc.docId} className="relative pb-1 last:pb-0">
            {/* Timeline dot */}
            <div
              className={`absolute -left-[9px] top-[5px] w-2 h-2 rounded-full ${
                isCurrent ? "ring-2 ring-offset-1" : ""
              }`}
              style={{
                backgroundColor: isCurrent ? "#003087" : "#cbd5e1",
              }}
            />

            {/* Content */}
            <div className="ml-2 pb-3">
              {isCurrent ? (
                <span
                  className="text-xs font-semibold"
                  style={{ color: "#1f2a37" }}
                >
                  {doc.documentNumber || doc.title}
                  {doc.displayStatus === "CURRENT" && (
                    <span
                      className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase"
                      style={{
                        backgroundColor: "rgba(22,163,74,0.08)",
                        color: "#16a34a",
                      }}
                    >
                      <CheckCircle size={9} weight="fill" />
                      {t("knowledge.current")}
                    </span>
                  )}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onFocusNavigate?.(doc.docId)}
                  className="text-xs font-medium hover:underline text-left"
                  style={{ color: "#003087" }}
                >
                  {doc.documentNumber || doc.title}
                </button>
              )}

              {doc.title && doc.documentNumber && (
                <span
                  className="block text-[10px]"
                  style={{ color: "#9aa3b2" }}
                >
                  {doc.title.length > 60
                    ? doc.title.slice(0, 60) + "…"
                    : doc.title}
                </span>
              )}

              {doc.issueDate && (
                <span
                  className="block text-[10px]"
                  style={{ color: "#9aa3b2" }}
                >
                  {formatDate(doc.issueDate)}
                </span>
              )}
            </div>

            {/* Connector arrow */}
            {!isLast && (
              <div
                className="absolute left-[-5px] text-[10px] leading-none"
                style={{ color: "#cbd5e1", bottom: "8px" }}
              >
                ↓
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
