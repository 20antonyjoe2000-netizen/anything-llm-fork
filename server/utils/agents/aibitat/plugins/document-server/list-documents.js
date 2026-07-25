const docLib = require("./lib.js");

module.exports.ListDocuments = {
  name: "list-documents",
  plugin: function () {
    return {
      name: this.name,
      setup(aibitat) {
        aibitat.function({
          super: aibitat,
          name: this.name,
          description:
            "List all documents available in the current workspace that can be served to the user for download. " +
            "Returns each document's docId, title, file extension, word count, and whether the original file is downloadable. " +
            "Call this tool when the user asks what documents are available, or before serving a document to find its docId.",
          examples: [
            {
              prompt: "What documents do you have?",
              call: JSON.stringify({}),
            },
            {
              prompt: "Show me the list of forms I can download",
              call: JSON.stringify({}),
            },
          ],
          parameters: {
            $schema: "http://json-schema.org/draft-07/schema#",
            type: "object",
            properties: {},
            additionalProperties: false,
          },
          handler: async function () {
            try {
              this.super.handlerProps.log(`Using the list-documents tool.`);
              const invocation = this.super.handlerProps.invocation;
              const workspace =
                await docLib.workspaceFromInvocation(invocation);
              if (!workspace) {
                return "No workspace is associated with this conversation. Documents cannot be listed.";
              }
              const docs = await docLib.listServableDocuments(workspace.id);
              if (docs.length === 0) {
                return "There are no documents in this workspace yet.";
              }
              const servable = docs.filter((d) => d.hasOriginal);
              const summary =
                `This workspace has ${docs.length} document(s), ` +
                `of which ${servable.length} can be served as downloadable files:\n\n` +
                docs
                  .map(
                    (d) =>
                      `- docId: ${d.docId}\n  title: "${d.title}"\n  extension: ${d.extension || "unknown"}\n  words: ${d.wordCount}\n  downloadable: ${d.hasOriginal ? "yes" : "no (original file not preserved)"}`
                  )
                  .join("\n\n");
              return summary;
            } catch (e) {
              this.super.handlerProps.log(`list-documents error: ${e.message}`);
              return `Error listing documents: ${e.message}`;
            }
          },
        });
      },
    };
  },
};
