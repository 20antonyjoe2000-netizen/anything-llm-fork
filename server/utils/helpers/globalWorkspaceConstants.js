// Constants for the system-managed global workspace.
// Kept in a tiny standalone module to avoid a circular require between
// helpers/globalWorkspace.js (which imports the Workspace model) and the
// Workspace model (which needs the slug constant for listing filters).

const GLOBAL_SLUG = "__global__";
const GLOBAL_NAME = "Global";

module.exports = { GLOBAL_SLUG, GLOBAL_NAME };
