import { Link } from "react-router-dom";

const TABS = [
  { key: "all", label: "All", href: "/documents" },
  { key: "circular", label: "Circulars", href: "/documents/circular" },
  { key: "sop", label: "SOPs", href: "/documents/sop" },
  { key: "cbs_manual", label: "CBS Manuals", href: "/documents/cbs-manual" },
  { key: "form", label: "Forms", href: "/documents/form" },
];

export default function KnowledgeTabs({ activeType }) {
  return (
    <div className="flex gap-1 mb-6 overflow-x-auto -mx-2 px-2">
      {TABS.map((tab) => {
        const isActive =
          activeType === tab.key ||
          (activeType === "other" && tab.key === "all");
        return (
          <Link
            key={tab.key}
            to={tab.href}
            className={`flex items-center px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all duration-200 ${
              isActive
                ? "text-white shadow-sm"
                : "text-gray-600 hover:bg-white/80"
            }`}
            style={{
              backgroundColor: isActive ? "#003087" : "transparent",
              color: isActive ? "#fff" : undefined,
            }}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
