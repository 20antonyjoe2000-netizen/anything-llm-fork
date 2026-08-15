import { useTranslation } from "react-i18next";

function defaultSuggestions(t) {
  return [
    { heading: "", message: t("main-page.suggested.openAccount") },
    { heading: "", message: t("main-page.suggested.lockerCharges") },
    { heading: "", message: t("main-page.suggested.closeRd") },
    { heading: "", message: t("main-page.suggested.latestKyc") },
  ];
}

export default function SuggestedMessages({
  suggestedMessages = [],
  sendCommand,
}) {
  const { t } = useTranslation();
  const messages =
    suggestedMessages && suggestedMessages.length > 0
      ? suggestedMessages
      : defaultSuggestions(t);

  return (
    <div className="flex flex-col w-full max-w-[650px] mt-6 px-4">
      {messages.map((msg, index) => {
        const text = msg.heading?.trim()
          ? `${msg.heading.trim()} ${msg.message?.trim() || ""}`
          : msg.message?.trim() || "";
        if (!text) return null;

        return (
          <div key={index}>
            {index > 0 && (
              <div
                className="border-t"
                style={{ borderColor: "rgba(0,48,135,0.10)" }}
              />
            )}
            <button
              type="button"
              onClick={() => sendCommand({ text, autoSubmit: true })}
              className="w-full text-left py-3 px-3 text-sm font-normal leading-5 rounded-lg transition-colors"
              style={{ color: "#003087" }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "rgba(0,48,135,0.06)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
              }}
            >
              {text}
            </button>
          </div>
        );
      })}
    </div>
  );
}
