const docLib = require("./lib.js");

module.exports.ServeDocument = {
  name: "serve-document",
  plugin: function () {
    return {
      name: this.name,
      setup(aibitat) {
        aibitat.function({
          super: aibitat,
          name: this.name,
          description:
            "Serve a document from the current workspace to the user as a downloadable file. " +
            "The file appears as a download card in the chat. " +
            "Use this tool when the user explicitly asks for a file (e.g. 'give me the account opening form PDF', 'download the loan application', 'I need the KYC document'). " +
            "Only serve documents that exist in the workspace — call list-documents first if you are unsure of the docId. " +
            "Only documents whose original file has been preserved can be served.",
          examples: [
            {
              prompt: "Give me the account opening form PDF",
              call: JSON.stringify({
                docId: "48fc38d4-306f-4667-b452-27e224b06b08",
                reason: "Here is the account opening form you requested.",
              }),
            },
            {
              prompt: "Download the loan application form",
              call: JSON.stringify({
                docId: "a1b2c3d4-....",
                reason: "Serving the loan application form.",
              }),
            },
          ],
          parameters: {
            $schema: "http://json-schema.org/draft-07/schema#",
            type: "object",
            properties: {
              docId: {
                type: "string",
                description:
                  "The docId of the document to serve. Use the list-documents tool to find the correct docId.",
              },
              reason: {
                type: "string",
                description:
                  "A short message to the user explaining what is being served. Shown alongside the download card.",
              },
            },
            required: ["docId"],
            additionalProperties: false,
          },
          handler: async function ({ docId = "", reason = "" } = {}) {
            try {
              this.super.handlerProps.log(
                `Using the serve-document tool (docId=${docId}).`
              );
              const invocation = this.super.handlerProps.invocation;
              const workspace =
                await docLib.workspaceFromInvocation(invocation);
              if (!workspace) {
                return "No workspace is associated with this conversation. Documents cannot be served.";
              }

              const resolved = await docLib.resolveServableDocument(
                workspace.id,
                docId
              );
              if (!resolved) {
                return `Could not serve the document (docId="${docId}"). Either it does not exist in this workspace, or its original file is not available for download. Call list-documents to see which documents can be served.`;
              }

              const { displayFilename, fileSize } = resolved;

              this.super.introspect(
                `${this.caller}: Serving document "${displayFilename}" to the user.`
              );

              // Push the card to the live chat via websocket so the UI
              // renders a FileDownloadCard immediately (streaming path).
              this.super.socket.send("fileDownloadCard", {
                filename: displayFilename,
                fileSize,
                // Workspace-document routing fields. The frontend uses these
                // (instead of `storageFilename`) to hit the workspace-doc
                // download endpoint rather than the agent-generated-file one.
                workspaceDocId: String(docId),
                workspaceSlug: workspace.slug,
              });

              // Persist the same payload as an output so the card re-renders
              // when the chat is reloaded from the database.
              if (!this.super._pendingOutputs) {
                this.super._pendingOutputs = [];
              }
              this.super._pendingOutputs.push({
                type: "WorkspaceDocumentDownload",
                payload: {
                  filename: displayFilename,
                  fileSize,
                  workspaceDocId: String(docId),
                  workspaceSlug: workspace.slug,
                },
              });

              return `Serving document "${displayFilename}" (${(fileSize / 1024).toFixed(2)}KB) to the user as a downloadable file. The download card has been shown in the chat.${
                reason ? ` Note to user: ${reason}` : ""
              } You can continue the conversation.`;
            } catch (e) {
              this.super.handlerProps.log(`serve-document error: ${e.message}`);
              this.super.introspect(`Error: ${e.message}`);
              return `Error serving document: ${e.message}`;
            }
          },
        });
      },
    };
  },
};
