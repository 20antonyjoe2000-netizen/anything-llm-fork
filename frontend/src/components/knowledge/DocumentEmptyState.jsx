import { MagnifyingGlass } from "@phosphor-icons/react";

export default function DocumentEmptyState({ title, body }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-16 px-4">
      <div
        className="flex items-center justify-center h-14 w-14 rounded-2xl mb-4"
        style={{ backgroundColor: "rgba(0,48,135,0.07)" }}
      >
        <MagnifyingGlass className="h-6 w-6" style={{ color: "#003087" }} />
      </div>
      <h2 className="text-base font-semibold" style={{ color: "#1f2a37" }}>
        {title}
      </h2>
      <p className="text-sm mt-1 max-w-md" style={{ color: "#6b7280" }}>
        {body}
      </p>
    </div>
  );
}
