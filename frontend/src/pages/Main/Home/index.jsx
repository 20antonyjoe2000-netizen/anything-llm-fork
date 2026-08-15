import React, { useState, useEffect, useCallback } from "react";
import { isMobile } from "react-device-detect";
import { TTSProvider } from "@/components/contexts/TTSProvider";
import { DnDFileUploaderProvider } from "@/components/WorkspaceChat/ChatContainer/DnDWrapper";
import ChatContainer from "@/components/WorkspaceChat/ChatContainer";
import Workspace from "@/models/workspace";
import { GLOBAL_WORKSPACE_SLUG, NEW_TEMP_CHAT_EVENT } from "@/utils/constants";

export default function Home() {
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  // Changing this key forces ChatContainer to remount with a fresh state.
  const [chatKey, setChatKey] = useState(0);

  useEffect(() => {
    async function init() {
      const ws = await Workspace.bySlug(GLOBAL_WORKSPACE_SLUG);
      if (ws) {
        const [suggestedMessages, { showAgentCommand }] = await Promise.all([
          Workspace.getSuggestedMessages(GLOBAL_WORKSPACE_SLUG),
          Workspace.agentCommandAvailable(GLOBAL_WORKSPACE_SLUG),
        ]);
        setWorkspace({
          ...ws,
          suggestedMessages,
          showAgentCommand,
        });
      }
      setLoading(false);
    }
    init();
  }, []);

  // "New Chat" — resets the ephemeral chat by remounting ChatContainer and
  // cleaning up any per-conversation parsed files uploaded during the chat.
  const handleNewChat = useCallback(async () => {
    if (workspace?.slug) {
      try {
        const files = await Workspace.getParsedFiles(workspace.slug, null);
        if (files?.length > 0) {
          await Workspace.deleteParsedFiles(
            workspace.slug,
            files.map((f) => f.id)
          );
        }
      } catch (e) {
        console.error("Failed to clean up temp chat files:", e);
      }
    }
    setChatKey((k) => k + 1);
  }, [workspace?.slug]);

  useEffect(() => {
    window.addEventListener(NEW_TEMP_CHAT_EVENT, handleNewChat);
    return () => window.removeEventListener(NEW_TEMP_CHAT_EVENT, handleNewChat);
  }, [handleNewChat]);

  if (loading) {
    return (
      <div
        style={{ height: isMobile ? "100%" : "calc(100% - 32px)" }}
        className="transition-all duration-500 relative md:ml-[2px] md:mr-[16px] md:my-[16px] md:rounded-[16px] bg-zinc-900 light:bg-white w-full h-full overflow-hidden"
      />
    );
  }

  if (!workspace) {
    return (
      <div
        style={{ height: isMobile ? "100%" : "calc(100% - 32px)" }}
        className="transition-all duration-500 relative md:ml-[2px] md:mr-[16px] md:my-[16px] md:rounded-[16px] bg-zinc-900 light:bg-white w-full h-full overflow-hidden"
      >
        <div className="flex flex-col h-full w-full items-center justify-center">
          <p className="text-white/60 text-sm text-center">
            Global workspace is not available. Please ensure the server is
            running.
          </p>
        </div>
      </div>
    );
  }

  return (
    <TTSProvider>
      <DnDFileUploaderProvider workspace={workspace} threadSlug={null}>
        <ChatContainer
          key={chatKey}
          workspace={workspace}
          threadSlug={null}
          knownHistory={[]}
          ephemeral={true}
        />
      </DnDFileUploaderProvider>
    </TTSProvider>
  );
}
