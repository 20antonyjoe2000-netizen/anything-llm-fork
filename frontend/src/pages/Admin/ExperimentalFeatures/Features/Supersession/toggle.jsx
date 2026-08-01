import System from "@/models/system";
import showToast from "@/utils/toast";
import { useState } from "react";
import Toggle from "@/components/lib/Toggle";

export default function SupersessionToggle({ enabled = true, onToggle }) {
  const [status, setStatus] = useState(enabled);

  async function toggleFeatureFlag() {
    const updated =
      await System.experimentalFeatures.supersessionResolution.toggleFeature(
        !status
      );
    if (!updated) {
      showToast("Failed to update status of feature.", "error", {
        clear: true,
      });
      return false;
    }

    setStatus(!status);
    showToast(
      `Supersession-aware retrieval has been ${
        !status ? "enabled" : "disabled"
      }.`,
      "success",
      { clear: true }
    );
    onToggle();
  }

  return (
    <div className="p-4">
      <div className="flex flex-col gap-y-6 max-w-[500px]">
        <div className="flex items-center justify-between">
          <h2 className="text-theme-text-primary text-md font-bold">
            Supersession-Aware Retrieval
          </h2>
          <Toggle size="lg" enabled={status} onChange={toggleFeatureFlag} />
        </div>
        <div className="flex flex-col space-y-4">
          <p className="text-theme-text-secondary text-sm">
            When enabled, the system will detect when retrieved documents have
            been superseded by newer versions, and will automatically expand the
            context to include the current authoritative instruction.
          </p>
          <p className="text-theme-text-secondary text-sm">
            The prompt will be informed which documents are current vs
            superseded, and the LLM will prefer the current instruction when
            answering questions.
          </p>
          <p className="text-theme-text-secondary text-xs italic">
            This feature requires circular documents to have supersession
            metadata configured in the Knowledge Library.
          </p>
        </div>
      </div>
    </div>
  );
}
