import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";

import { useCanvasEditor } from "@/components/canvas-editor/editor-api";
import { createCanvasNavigationActions } from "@/components/canvas-workbench/canvas-actions";
import { useCanvasTaskHistory } from "@/components/canvas-workbench/canvas-dialog-host";
import {
  CanvasSessionProvider,
  hasCanvasCapability,
  useRegisterCanvasSession,
  type CanvasSession,
} from "@/components/canvas-workbench/canvas-session";
import { CanvasWorkbench } from "@/components/canvas-workbench/canvas-workbench";
import type { CanvasTasksAdapter } from "@/components/canvas-workbench/task-history";
import {
  CanvasWorkbenchExtensions,
  type CanvasWorkbenchExtension,
} from "@/components/canvas-workbench/workbench-extension";
import { useCanvasExport } from "@/hooks/use-canvas-export";

import { useCanvasAgentExtension } from "./canvas-agent-extension";
import { AgentHostProvider } from "./agent-host";

export function useEditableCanvasShortcuts() {
  const [open, onOpenChange] = useState(false);
  const openShortcuts = useCallback(() => onOpenChange(true), []);
  return { open, onOpenChange, openShortcuts };
}

export function useEditableWorkbenchControls(adapter: CanvasTasksAdapter) {
  const { canvasId, title, saveNow, graphAdapter } = useCanvasEditor();
  const { exporting, cancelling, startExport, cancelExport, dispose } = useCanvasExport({
    canvasId,
    title,
    saveNow,
    getVersion: graphAdapter.getExportVersion,
  });
  return {
    ...useCanvasTaskHistory(adapter),
    startExport,
    dispose,
    exportProgress: { open: exporting, cancelling, onCancel: cancelExport },
  };
}

type EditableCanvasWorkbenchProps = {
  session: CanvasSession;
  controls: ReturnType<typeof useEditableWorkbenchControls>;
  shortcuts: ReturnType<typeof useEditableCanvasShortcuts>;
  extensions: readonly CanvasWorkbenchExtension[];
  backTo?: string;
  children?: ReactNode;
};

export function EditableCanvasWorkbench(props: EditableCanvasWorkbenchProps) {
  const editor = useCanvasEditor();
  const { session } = props;
  const registerSession = useRegisterCanvasSession();
  useEffect(() => {
    registerSession(session);
    return () => registerSession(null);
  }, [registerSession, session]);
  return (
    <CanvasSessionProvider value={session}>
      <AgentHostProvider canvasId={editor.canvasId}>
        <EditableCanvasWorkbenchContent {...props} />
      </AgentHostProvider>
    </CanvasSessionProvider>
  );
}

function EditableCanvasWorkbenchContent({
  session,
  controls,
  shortcuts,
  extensions,
  backTo,
  children,
}: EditableCanvasWorkbenchProps) {
  const editor = useCanvasEditor();
  const navigate = useNavigate();
  const { t } = useTranslation("collab");
  const { extension: assistant, reserveForPet } = useCanvasAgentExtension(session, editor.canvasId);
  const slots = [
    {
      id: "navigation",
      actions: createCanvasNavigationActions(
        session,
        backTo ? { label: t("page.backToList"), invoke: () => navigate(backTo) } : undefined,
      ),
    },
    ...extensions,
    assistant,
  ];
  const syncing = session.state.mode === "collaboration-editor";
  return (
    <CanvasWorkbenchExtensions
      extensions={slots}
      overlay={
        <CanvasWorkbench
          editor={editor}
          minimap={editor.minimap}
          onMinimapChange={editor.setMinimap}
          onOpenShortcuts={shortcuts.openShortcuts}
          shortcuts={shortcuts}
          exportProgress={
            hasCanvasCapability(session, "export") ? controls.exportProgress : undefined
          }
          taskHistory={controls.taskHistory}
          reserveForPet={reserveForPet}
          header={{ syncing }}
          extensions={slots}
        />
      }
    >
      {children}
    </CanvasWorkbenchExtensions>
  );
}
