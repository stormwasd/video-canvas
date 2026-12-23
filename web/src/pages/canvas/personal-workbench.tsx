import i18n from "i18next";
import { useCallback, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useCanvasEditor } from "@/components/canvas-editor/editor-api";
import { createPersonalCanvasSession } from "@/hooks/canvas-session-factories";
import { useCreatePersonalCanvas } from "@/hooks/use-create-personal-canvas";
import { useNavigate } from "react-router";
import { canvasNotice } from "@/utils/pet/notice";
import { usePersonalTaskAdapter } from "@/hooks/use-canvas-task-adapters";
import {
  canvasMemberRequests,
  createCanvasArchiveAdapter,
  createCanvasModeAdapter,
} from "@/hooks/use-canvas-collaboration-adapters";
import {
  EditableCanvasWorkbench,
  useEditableWorkbenchControls,
  type useEditableCanvasShortcuts,
} from "./editable-canvas-workbench";
import { useCanvasSharingExtension } from "./canvas-sharing-extension";

function useLeavePersonalCanvas(
  saveNow: () => Promise<boolean>,
  navigate: ReturnType<typeof useNavigate>,
) {
  const callbacks = useRef({ navigate, saveNow });
  useLayoutEffect(() => {
    callbacks.current = { navigate, saveNow };
  }, [navigate, saveNow]);
  return useCallback(async () => {
    const current = callbacks.current;
    if (!(await current.saveNow())) {
      canvasNotice("error", i18n.t("collab:page.leaveSaveFailed"), { id: "leave-save-failed" });
      return;
    }
    current.navigate("/");
  }, []);
}

/**
 * 无限画布页面的外壳：顶栏、底部工具条、空状态、视图控件、统计条、Agent 入口、快捷键说明，
 * 以及标签页标题（带 Agent 状态）。会话包住编辑器，工作台通过 overlay 插槽渲染在画布内。
 */
export function PersonalWorkbench({
  children,
  shortcuts,
}: {
  children?: ReactNode;
  shortcuts: ReturnType<typeof useEditableCanvasShortcuts>;
}) {
  const editor = useCanvasEditor();
  const { createCanvas, creatingCanvas } = useCreatePersonalCanvas(editor.saveNow);
  const navigate = useNavigate();
  const controls = useEditableWorkbenchControls(usePersonalTaskAdapter(editor.getNodes));
  const modeAdapter = useMemo(() => createCanvasModeAdapter(editor.canvasId), [editor.canvasId]);
  const archiveAdapter = useMemo(
    () =>
      createCanvasArchiveAdapter(editor.canvasId, () =>
        navigate("/canvases?scope=mine", { replace: true }),
      ),
    [editor.canvasId, navigate],
  );
  const {
    dispose,
    openTaskHistory,
    startExport,
    taskHistory: { adapter: tasks },
  } = controls;
  const leave = useLeavePersonalCanvas(editor.saveNow, navigate);
  /** 保存进度和版本由图谱适配器读出，方法引用可在值变化时保持不变。 */
  const revision = editor.getVersion();
  const hasUnsaved = editor.graphAdapter.localSync?.hasUnsaved() ?? false;
  const session = useMemo(
    () =>
      createPersonalCanvasSession(editor, {
        createCanvas,
        creatingCanvas,
        mode: modeAdapter,
        archive: archiveAdapter,
        members: canvasMemberRequests,
        tasks,
        openTaskHistory,
        exportCanvas: startExport,
        leave,
        revision,
        hasUnsaved,
        dispose,
      }),
    [
      archiveAdapter,
      createCanvas,
      creatingCanvas,
      dispose,
      editor,
      startExport,
      hasUnsaved,
      leave,
      modeAdapter,
      openTaskHistory,
      revision,
      tasks,
    ],
  );
  const sharing = useCanvasSharingExtension({
    canvasId: editor.canvasId,
    session,
    transferred: () => navigate("/canvases?scope=mine", { replace: true }),
    collaborationStarted: () =>
      navigate(`/canvas/${editor.canvasId}/collaboration`, { replace: true }),
  });
  return (
    <EditableCanvasWorkbench
      session={session}
      controls={controls}
      shortcuts={shortcuts}
      extensions={[sharing]}
    >
      {children}
    </EditableCanvasWorkbench>
  );
}
