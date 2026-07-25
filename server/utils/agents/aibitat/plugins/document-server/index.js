const { ListDocuments } = require("./list-documents.js");
const { ServeDocument } = require("./serve-document.js");

/**
 * Document-server agent plugin.
 *
 * A multi-plugin (array) that exposes two sub-tools the LLM can call:
 *   - `document-server#list-documents` — list servable documents in the workspace.
 *   - `document-server#serve-document` — serve a document as a download card.
 *
 * The sub-tools use the parent#child naming convention so they are loaded
 * by `#attachPlugins` in `server/utils/agents/index.js`. The parent is added
 * to `DEFAULT_SKILLS` so the tools are enabled in every workspace by default.
 */
const documentServerAgent = {
  name: "document-server",
  startupConfig: { params: {} },
  plugin: [ListDocuments, ServeDocument],
};

module.exports = { documentServerAgent };
