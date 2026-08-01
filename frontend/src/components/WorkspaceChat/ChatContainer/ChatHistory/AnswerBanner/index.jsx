import { useTranslation } from "react-i18next";
import { CheckCircle, Warning, Info } from "@phosphor-icons/react";

/**
 * Compact answer-header banner rendered above assistant text.
 * Derives its content entirely from the sources[] array.
 * Only renders when at least one source has supersession metadata.
 */
export default function AnswerBanner({ sources = [] }) {
  const { t } = useTranslation();

  const supersededSources = sources.filter(
    (s) => s.supersession?.displayStatus === "SUPERSEDED"
  );
  const currentSources = sources.filter(
    (s) => s.supersession?.displayStatus === "CURRENT"
  );
  const hasSupersession =
    supersededSources.length > 0 || currentSources.length > 0;

  if (!hasSupersession) return null;

  const hasMultipleCurrent = currentSources.length > 1;
  const hasAmbiguous = sources.some((s) => s.supersession?.ambiguous);
  const hasBroken = sources.some((s) => s.supersession?.brokenRelationship);
  const hasSupersededAndCurrent =
    supersededSources.length > 0 && currentSources.length > 0;

  // Primary source to feature (the CURRENT one, or first superseded if no current)
  const primarySource = currentSources[0] || supersededSources[0];
  const docNumber =
    primarySource?.supersession?.documentNumber ||
    primarySource?.title ||
    "Unknown";

  return (
    <div className="mb-3 p-3 rounded-lg border border-theme-modal-border bg-theme-bg-secondary/50">
      {hasMultipleCurrent ? (
        <div className="flex items-start gap-2">
          <Warning
            size={16}
            weight="fill"
            className="mt-0.5 flex-shrink-0"
            style={{ color: "#d97706" }}
          />
          <p className="text-xs text-theme-text-primary">
            {t("explainability.multipleCurrent")}
          </p>
        </div>
      ) : hasAmbiguous ? (
        <div className="flex items-start gap-2">
          <Warning
            size={16}
            weight="fill"
            className="mt-0.5 flex-shrink-0"
            style={{ color: "#d97706" }}
          />
          <p className="text-xs text-theme-text-primary">
            {t("explainability.ambiguousSuccessors")}
          </p>
        </div>
      ) : hasBroken ? (
        <div className="flex items-start gap-2">
          <Info
            size={16}
            className="mt-0.5 flex-shrink-0"
            style={{ color: "#6b7280" }}
          />
          <p className="text-xs text-theme-text-primary">
            {t("explainability.brokenRelationship")}
          </p>
        </div>
      ) : hasSupersededAndCurrent ? (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <CheckCircle size={16} weight="fill" style={{ color: "#16a34a" }} />
            <span
              className="text-xs font-semibold"
              style={{ color: "#16a34a" }}
            >
              {t("explainability.basedOn")} {docNumber}
            </span>
          </div>
          <p className="text-[11px] text-theme-text-secondary pl-6">
            {t("explainability.newerSupersedes")}
          </p>
          {primarySource?.supersession?.currentInstruction?.effectiveDate && (
            <p className="text-[11px] text-theme-text-secondary pl-6">
              {t("explainability.effectiveLabel")}:{" "}
              {primarySource.supersession.currentInstruction.effectiveDate}
            </p>
          )}
        </div>
      ) : currentSources.length === 1 ? (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <CheckCircle size={16} weight="fill" style={{ color: "#16a34a" }} />
            <span
              className="text-xs font-semibold"
              style={{ color: "#16a34a" }}
            >
              {t("explainability.basedOn")} {docNumber}
            </span>
          </div>
          <p className="text-[11px] text-theme-text-secondary pl-6">
            {t("explainability.currentVerifiedInstruction")}
          </p>
          {primarySource?.supersession?.effectiveDate && (
            <p className="text-[11px] text-theme-text-secondary pl-6">
              {t("explainability.effectiveLabel")}:{" "}
              {primarySource.supersession.effectiveDate}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
