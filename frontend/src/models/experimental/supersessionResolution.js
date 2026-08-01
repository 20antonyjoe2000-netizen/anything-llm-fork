import { API_BASE } from "@/utils/constants";
import { baseHeaders } from "@/utils/request";

const SupersessionResolution = {
  featureFlag: "supersession_resolution",
  toggleFeature: async function (updatedStatus = true) {
    return await fetch(
      `${API_BASE}/experimental/toggle-supersession-resolution`,
      {
        method: "POST",
        headers: baseHeaders(),
        body: JSON.stringify({ updatedStatus }),
      }
    )
      .then((res) => {
        if (!res.ok) throw new Error("Could not update status.");
        return true;
      })
      .then((res) => res)
      .catch((e) => {
        console.error(e);
        return false;
      });
  },
};

export default SupersessionResolution;
