import LiveSyncToggle from "./Features/LiveSync/toggle";
import SupersessionToggle from "./Features/Supersession/toggle";

export const configurableFeatures = {
  experimental_live_file_sync: {
    title: "Live Document Sync",
    component: LiveSyncToggle,
    key: "experimental_live_file_sync",
  },
  supersession_resolution: {
    title: "Supersession-Aware Retrieval",
    component: SupersessionToggle,
    key: "supersession_resolution",
  },
};
