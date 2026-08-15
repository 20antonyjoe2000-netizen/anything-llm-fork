import { MagnifyingGlass } from "@phosphor-icons/react";

export default function KnowledgeSearch({ value, onChange, placeholder }) {
  return (
    <div className="relative mb-6">
      <MagnifyingGlass
        className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5"
        style={{ color: "#9aa3b2" }}
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder || "Search documents..."}
        className="w-full h-12 pl-11 pr-4 rounded-xl bg-white border focus:outline-none focus:ring-2 text-sm transition-colors"
        style={{
          borderColor: "#e2e8f0",
          color: "#1f2a37",
        }}
        onFocus={(e) => (e.currentTarget.style.borderColor = "#003087")}
        onBlur={(e) => (e.currentTarget.style.borderColor = "#e2e8f0")}
      />
    </div>
  );
}
