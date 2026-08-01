const { SystemSettings } = require("../../models/systemSettings");
const { EventLogs } = require("../../models/eventLogs");
const { Telemetry } = require("../../models/telemetry");
const { reqBody } = require("../../utils/http");
const {
  flexUserRoleValid,
  ROLES,
} = require("../../utils/middleware/multiUserProtected");
const { validatedRequest } = require("../../utils/middleware/validatedRequest");

function supersessionResolutionEndpoints(app) {
  if (!app) return;

  app.post(
    "/experimental/toggle-supersession-resolution",
    [validatedRequest, flexUserRoleValid([ROLES.admin])],
    async (request, response) => {
      try {
        const { updatedStatus = true } = reqBody(request);
        const newStatus =
          SystemSettings.validations.supersession_resolution(updatedStatus);
        const currentStatus =
          (await SystemSettings.get({ label: "supersession_resolution" }))
            ?.value || "enabled";
        if (currentStatus === newStatus)
          return response
            .status(200)
            .json({ supersessionEnabled: newStatus === "enabled" });

        await SystemSettings._updateSettings({
          supersession_resolution: newStatus,
        });
        if (newStatus === "enabled") {
          await Telemetry.sendTelemetry("experimental_feature_enabled", {
            feature: "supersession_resolution",
          });
          await EventLogs.logEvent("experimental_feature_enabled", {
            feature: "supersession_resolution",
          });
        }

        return response.status(200).json({
          supersessionEnabled: newStatus === "enabled",
        });
      } catch (e) {
        console.error(e.message, e);
        return response.sendStatus(500).end();
      }
    }
  );
}

module.exports = { supersessionResolutionEndpoints };
