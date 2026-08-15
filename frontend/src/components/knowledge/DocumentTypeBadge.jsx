const TYPE_LABELS = {
  circular: "Circular",
  sop: "SOP",
  cbs_manual: "CBS Manual",
  form: "Form",
  other: "Other",
};

export function documentTypeLabel(type) {
  return TYPE_LABELS[type] || "Other";
}

export default function DocumentTypeBadge({ type }) {
  const label = TYPE_LABELS[type];
  if (!label || type === "other") return null;

  const colors = {
    circular: { bg: "rgba(0,48,135,0.08)", text: "#003087" },
    sop: { bg: "rgba(22,163,74,0.08)", text: "#16a34a" },
    cbs_manual: { bg: "rgba(13,148,136,0.08)", text: "#0d9488" },
    form: { bg: "rgba(234,179,8,0.12)", text: "#a16207" },
  };
  const { bg, text } = colors[type] || { bg: "#f0f0f0", text: "#666" };

  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide"
      style={{ backgroundColor: bg, color: text }}
    >
      {label}
    </span>
  );
}
