import { useTranslation } from "react-i18next";

/**
 * Answer footnotes rendered below the AI text, above Citations.
 * Shows "Historical references considered" + "Current authoritative instruction"
 * when supersession occurred. Only renders when superseded + current coexist.
 */
export default function AnswerFootnotes({ sources = [] }) {
  const { t } = useTranslation();

  const supersededSources = sources.filter(
    (s) => s.supersession?.displayStatus === "SUPERSEDED"
  );
  const currentSources = sources.filter(
    (s) => s.supersession?.displayStatus === "CURRENT"
  );

  // Only render when supersession actually occurred (both present)
  if (supersededSources.length === 0 || currentSources.length === 0)
    return null;

  // Deduplicate by documentNumber
  const historicalDocs = [
    ...new Set(
      supersededSources
        .map((s) => s.supersession?.documentNumber || s.title)
        .filter(Boolean)
    ),
  ];
  const currentDocs = [
    ...new Set(
      currentSources
        .map((s) => s.supersession?.documentNumber || s.title)
        .filter(Boolean)
    ),
  ];

  return (
    <div className="mt-2 mb-1 px-3 py-2 rounded-lg text-[11px] text-theme-text-secondary border border-theme-modal-border/50 bg-theme-bg-secondary/30">
      <p className="font-medium mb-1">
        {t("explainability.historicalReferences")}
      </p>
      <ul className="list-disc pl-4 mb-2">
        {historicalDocs.map((doc) => (
          <li key={doc}>{doc}</li>
        ))}
      </ul>
      <p className="font-medium mb-1">
        {t("explainability.currentAuthoritative")}
      </p>
      <ul className="list-disc pl-4">
        {currentDocs.map((doc) => (
          <li key={doc}>{doc}</li>
        ))}
      </ul>
    </div>
  );
}
