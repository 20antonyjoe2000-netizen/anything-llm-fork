import { Lock } from "@phosphor-icons/react";

export default function TrustBadge() {
  return (
    <div className="flex flex-col items-center justify-center gap-y-1 py-4">
      <div
        className="flex items-center gap-x-2 text-xs"
        style={{ color: "#999999" }}
      >
        <Lock className="h-3 w-3" />
        <span>Secure &bull; Reliable &bull; Trusted</span>
      </div>
      <p className="text-xs" style={{ color: "#999999" }}>
        Indian Bank Internal Use Only
      </p>
    </div>
  );
}
