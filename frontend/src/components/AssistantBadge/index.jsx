import { useEffect, useState } from "react";
import { Sparkle } from "@phosphor-icons/react";
import WorkspaceDocuments from "@/models/workspaceDocuments";
import { GLOBAL_WORKSPACE_SLUG } from "@/utils/constants";
import { useTranslation } from "react-i18next";

function formatRelative(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const diff = Date.now() - d.getTime();
  const day = 24 * 60 * 60 * 1000;
  if (diff < day)
    return d.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    });
  if (diff < 7 * day) {
    const days = Math.max(1, Math.round(diff / day));
    return `${days}d ago`;
  }
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function AssistantBadge({ slug }) {
  const { t } = useTranslation();
  const [updated, setUpdated] = useState(null);

  useEffect(() => {
    let alive = true;
    if (!slug) return;
    WorkspaceDocuments.list(slug).then((docs) => {
      if (!alive || !Array.isArray(docs)) return;
      if (!docs.length) {
        setUpdated(null);
        return;
      }
      const max = docs
        .map((d) => new Date(d.createdAt).getTime())
        .filter((n) => !Number.isNaN(n))
        .reduce((a, b) => (b > a ? b : a), 0);
      setUpdated(max ? new Date(max) : null);
    });
    return () => {
      alive = false;
    };
  }, [slug]);

  return (
    <div className="hidden md:flex items-center gap-x-2 px-3 h-9 rounded-full absolute top-3 z-[2] left-11 bg-white/10 backdrop-blur-sm border border-white/10">
      <Sparkle className="h-4 w-4" style={{ color: "#fecf56" }} weight="fill" />
      <span className="text-xs font-semibold text-white light:!text-white whitespace-nowrap">
        {t("assistant.name")}
      </span>
      {updated && (
        <span className="text-xs text-white/60 whitespace-nowrap">
          • {t("assistant.updated")} {formatRelative(updated)}
        </span>
      )}
    </div>
  );
}

AssistantBadge.defaultProps = { slug: GLOBAL_WORKSPACE_SLUG };
