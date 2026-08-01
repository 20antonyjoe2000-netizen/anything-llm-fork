import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  FolderOpen,
  BookOpen,
  ShieldCheck,
  LockKey,
} from "@phosphor-icons/react";
import paths from "@/utils/paths";

export default function QuickActions({ sendCommand }) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const actions = [
    {
      icon: FolderOpen,
      label: t("main-page.quickActions.browseDocuments"),
      description: t("main-page.quickActions.browseDocumentsDesc"),
      onClick: () => navigate(paths.documents()),
    },
    {
      icon: ShieldCheck,
      label: t("main-page.quickActions.askKyc"),
      description: t("main-page.quickActions.askKycDesc"),
      onClick: () =>
        sendCommand?.({
          text: t("main-page.quickActions.askKycPrompt"),
          autoSubmit: true,
        }),
    },
    {
      icon: LockKey,
      label: t("main-page.quickActions.askLocker"),
      description: t("main-page.quickActions.askLockerDesc"),
      onClick: () =>
        sendCommand?.({
          text: t("main-page.quickActions.askLockerPrompt"),
          autoSubmit: true,
        }),
    },
    {
      icon: BookOpen,
      label: t("main-page.quickActions.askRdClosure"),
      description: t("main-page.quickActions.askRdClosureDesc"),
      onClick: () =>
        sendCommand?.({
          text: t("main-page.quickActions.askRdClosurePrompt"),
          autoSubmit: true,
        }),
    },
  ];

  return (
    <div className="flex flex-wrap justify-center gap-3 mt-6 px-4">
      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          onClick={action.onClick}
          className="flex items-center gap-x-3 px-5 py-3 rounded-xl bg-white shadow-sm hover:shadow-md transition-all duration-200 text-left min-w-[220px] max-w-[300px]"
        >
          <div
            className="flex items-center justify-center h-9 w-9 rounded-lg flex-shrink-0"
            style={{ backgroundColor: "rgba(0, 48, 135, 0.08)" }}
          >
            <action.icon className="h-5 w-5" style={{ color: "#003087" }} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold" style={{ color: "#003087" }}>
              {action.label}
            </p>
            <p
              className="text-xs mt-0.5 leading-snug"
              style={{ color: "#666666" }}
            >
              {action.description}
            </p>
          </div>
        </button>
      ))}
    </div>
  );
}
