import { Funnel } from "@phosphor-icons/react";

export default function KnowledgeFilters({
  departments,
  selectedDepartment,
  onDepartmentChange,
  years,
  selectedYear,
  onYearChange,
  statuses,
  selectedStatus,
  onStatusChange,
}) {
  const hasAny =
    (departments && departments.length > 0) ||
    (years && years.length > 0) ||
    (statuses && statuses.length > 0);
  if (!hasAny) return null;

  return (
    <div className="flex flex-wrap items-center gap-3 mb-4">
      <Funnel className="h-4 w-4" style={{ color: "#9aa3b2" }} />

      {departments?.length > 0 && (
        <select
          value={selectedDepartment || ""}
          onChange={(e) => onDepartmentChange?.(e.target.value || null)}
          className="h-9 px-3 rounded-lg bg-white border text-xs font-medium focus:outline-none"
          style={{ borderColor: "#e2e8f0", color: "#1f2a37" }}
        >
          <option value="">All Departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      )}

      {years?.length > 0 && (
        <select
          value={selectedYear || ""}
          onChange={(e) => onYearChange?.(e.target.value || null)}
          className="h-9 px-3 rounded-lg bg-white border text-xs font-medium focus:outline-none"
          style={{ borderColor: "#e2e8f0", color: "#1f2a37" }}
        >
          <option value="">All Years</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      )}

      {statuses?.length > 0 && (
        <select
          value={selectedStatus || ""}
          onChange={(e) => onStatusChange?.(e.target.value || null)}
          className="h-9 px-3 rounded-lg bg-white border text-xs font-medium focus:outline-none"
          style={{ borderColor: "#e2e8f0", color: "#1f2a37" }}
        >
          <option value="">All Statuses</option>
          {statuses.map((s) => (
            <option key={s} value={s}>
              {s.charAt(0) + s.slice(1).toLowerCase()}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
