import { useTranslation } from "react-i18next";
import useUser from "@/hooks/useUser";
import { Robot, Folder, Upload } from "@phosphor-icons/react";

export default function QuickActions({
  hasAvailableWorkspace,
  onCreateAgent,
  onEditWorkspace,
  onUploadDocument,
}) {
  const { t } = useTranslation();
  const { user } = useUser();

  const actions = [
    {
      icon: Robot,
      label: t("main-page.quickActions.createAgent"),
      description: "Create a new AI agent",
      onClick: onCreateAgent,
      show: !user || ["admin"].includes(user?.role),
    },
    {
      icon: Folder,
      label: t("main-page.quickActions.editWorkspace"),
      description: "Manage your workspace",
      onClick: onEditWorkspace,
      show:
        hasAvailableWorkspace &&
        (!user || ["admin", "manager"].includes(user?.role)),
    },
    {
      icon: Upload,
      label: t("main-page.quickActions.uploadDocument"),
      description: "Upload and process PDFs",
      onClick: onUploadDocument,
      show: true,
    },
  ];

  return (
    <div className="flex flex-wrap justify-center gap-3 mt-6 px-4">
      {actions.map(
        (action) =>
          action.show && (
            <button
              key={action.label}
              type="button"
              onClick={action.onClick}
              className="flex items-center gap-x-3 px-5 py-3 rounded-xl bg-white shadow-sm hover:shadow-md transition-all duration-200 text-left min-w-[200px]"
            >
              <div
                className="flex items-center justify-center h-9 w-9 rounded-lg flex-shrink-0"
                style={{ backgroundColor: "rgba(0, 48, 135, 0.08)" }}
              >
                <action.icon className="h-5 w-5" style={{ color: "#003087" }} />
              </div>
              <div>
                <p
                  className="text-sm font-semibold"
                  style={{ color: "#003087" }}
                >
                  {action.label}
                </p>
                <p className="text-xs" style={{ color: "#666666" }}>
                  {action.description}
                </p>
              </div>
            </button>
          )
      )}
    </div>
  );
}
