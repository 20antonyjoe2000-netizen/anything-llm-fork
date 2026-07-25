import { useDocumentsSidebar, useSourcesSidebar } from "../../ChatSidebar";
import WorkspaceDocuments from "@/models/workspaceDocuments";

/**
 * Chat settings menu row that opens the documents sidebar panel.
 * Fetches the latest document list for the current workspace before
 * opening so the panel renders with up-to-date data.
 */
export default function DocumentsRow({ workspace, onClose }) {
  const { openSidebar, closeSidebar } = useDocumentsSidebar();
  const { closeSidebar: closeSources } = useSourcesSidebar();

  if (!workspace?.slug) return null;

  async function handleClick() {
    closeSources();
    closeSidebar();
    const documents = await WorkspaceDocuments.list(workspace.slug);
    openSidebar(documents);
    onClose?.();
  }

  return (
    <div
      onClick={handleClick}
      className="flex items-center px-2 py-1 rounded cursor-pointer hover:bg-zinc-700 light:hover:bg-slate-200"
    >
      <span className="text-sm font-normal text-white light:text-slate-800">
        Documents
      </span>
    </div>
  );
}
