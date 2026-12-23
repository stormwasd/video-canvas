import {
  CircleAlert,
  History,
  LogOut,
  MessageSquare,
  MousePointer2,
  Sparkles,
  UserRoundX,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useShallow } from "zustand/react/shallow";

import {
  CanvasGenerationProgressLayer,
  CanvasPresenceLayer,
  CanvasPresenceRoster,
} from "@/components/canvas-editor/collaboration-presence";
import { useCanvasEditor, useCanvasEditorNodes } from "@/components/canvas-editor/editor-api";
import { CanvasExitDialog } from "@/components/canvas-workbench/canvas-exit-dialog";
import { hasCanvasCapability } from "@/components/canvas-workbench/canvas-session";
import { createCollaborationCanvasSession } from "@/hooks/canvas-session-factories";
import type { CanvasWorkbenchExtension } from "@/components/canvas-workbench/workbench-extension";
import type { CollaborationWorkbenchConnection } from "@/hooks/use-canvas-collaboration";
import type { CanvasRoomPresence } from "@/utils/ws/canvas-presence";

import {
  EditableCanvasWorkbench,
  useEditableWorkbenchControls,
  type useEditableCanvasShortcuts,
} from "./editable-canvas-workbench";
import { CollaborationDialogs } from "./collaboration-dialogs";
import { CollaborationAgentSuggestions } from "./collaboration-agent-suggestions";
import { CanvasMentionNotice } from "./collaboration-mentions";
import { useCanvasSharingExtension } from "./canvas-sharing-extension";
import { useCollaborationTaskAdapter } from "@/hooks/use-canvas-task-adapters";
import {
  canvasMemberRequests,
  createCanvasArchiveAdapter,
  createCanvasCollaborationAdapters,
} from "@/hooks/use-canvas-collaboration-adapters";

export const sharedPath = "/canvases?scope=shared-canvas";
export const personalPath = "/canvases?scope=mine";

type Config = {
  connection: CollaborationWorkbenchConnection;
  presence: CanvasRoomPresence;
  shortcuts: ReturnType<typeof useEditableCanvasShortcuts>;
};

export function CollaborationWorkbench({
  connection,
  presence,
  shortcuts,
  children,
}: Config & { children?: ReactNode }) {
  const editor = useCanvasEditor();
  const navigate = useNavigate();
  const { epoch } = connection.state;
  const { discardAccess } = connection;
  const { t } = useTranslation("collab");
  const [conflictsOpen, setConflictsOpen] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [showPresence, setShowPresence] = useState(true);
  const [commentNode, setCommentNode] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const roster = useSyncExternalStore(
    presence.subscribeRoster,
    presence.getRoster,
    presence.getRoster,
  );
  const selectedNodeId = useCanvasEditorNodes(
    (nodes) => nodes.find((node) => node.selected && node.type !== "group")?.id,
  );
  const collaborationAdapters = useMemo(
    () =>
      createCanvasCollaborationAdapters({
        canvasId: editor.canvasId,
        getEpoch: () => epoch,
      }),
    [editor.canvasId, epoch],
  );
  const archiveAdapter = useMemo(
    () =>
      createCanvasArchiveAdapter(
        editor.canvasId,
        () => {
          discardAccess();
          navigate(personalPath, { replace: true });
        },
        epoch,
      ),
    [discardAccess, editor.canvasId, epoch, navigate],
  );
  const controls = useEditableWorkbenchControls(
    useCollaborationTaskAdapter(editor.canvasId, epoch),
  );
  const commentsAdapter = useMemo(
    () => ({ ...collaborationAdapters.comments, open: setCommentNode }),
    [collaborationAdapters.comments],
  );
  const historyAdapter = useMemo(
    () => ({ ...collaborationAdapters.history, open: () => setHistoryOpen(true) }),
    [collaborationAdapters.history],
  );
  const { canvasId, locateNode } = editor;
  const nodeIds = useCanvasEditorNodes(useShallow((nodes) => nodes.map((node) => node.id)));
  const collaborationSurface = useMemo(
    () => ({
      canvasId,
      epoch,
      locateNode,
      hasNode: (id: string) => nodeIds.includes(id),
      finishRetirement: () => {
        discardAccess();
        navigate(`/canvas/${canvasId}`, { replace: true });
      },
      openCopy: (id: string) => navigate(`/canvas/${encodeURIComponent(id)}`),
    }),
    [canvasId, discardAccess, epoch, locateNode, navigate, nodeIds],
  );
  const {
    dispose,
    openTaskHistory,
    startExport,
    taskHistory: { adapter: tasks },
  } = controls;
  const { leave } = collaborationAdapters;
  const callbacks = useRef({ discardAccess, leave, navigate });
  useLayoutEffect(() => {
    callbacks.current = { discardAccess, leave, navigate };
  }, [discardAccess, leave, navigate]);
  const leaveCanvas = useCallback(async () => {
    const current = callbacks.current;
    await current.leave();
    current.discardAccess();
    current.navigate(sharedPath, { replace: true });
  }, []);
  const revision = editor.getVersion();
  const onlineCount = roster.length;
  const session = useMemo(
    () =>
      createCollaborationCanvasSession(editor, {
        connection,
        revision,
        collaboration: collaborationSurface,
        onlineCount,
        tasks,
        openTaskHistory,
        adapters: {
          presence,
          comments: commentsAdapter,
          history: historyAdapter,
          members: canvasMemberRequests,
          conflicts: {
            open: () => setConflictsOpen(true),
            ...connection.conflicts,
          },
          mode: collaborationAdapters.mode,
          archive: connection.state.capabilities.has("archive") ? archiveAdapter : undefined,
          mentions: collaborationAdapters.mentions,
        },
        commands: { export: startExport, leave: leaveCanvas },
        dispose: () => {
          dispose();
          connection.dispose();
        },
      }),
    [
      archiveAdapter,
      collaborationAdapters,
      collaborationSurface,
      commentsAdapter,
      connection,
      dispose,
      editor,
      startExport,
      historyAdapter,
      leaveCanvas,
      onlineCount,
      openTaskHistory,
      presence,
      revision,
      tasks,
    ],
  );
  const canFollow = hasCanvasCapability(session, "follow");
  useEffect(() => {
    if (!canFollow) presence.stopFollowing();
  }, [canFollow, presence]);
  const sharing = useCanvasSharingExtension({
    canvasId: editor.canvasId,
    session,
    transferred: () => {
      discardAccess();
      navigate(personalPath, { replace: true });
    },
  });
  const extension: CanvasWorkbenchExtension = {
    id: "collaboration",
    actions: [
      {
        id: "comment",
        placement: "header",
        capability: "comment",
        label: t("workbench.comment"),
        icon: <MessageSquare />,
        disabled: () => !selectedNodeId,
        onInvoke: () => {
          if (selectedNodeId) session.comments?.open(selectedNodeId);
        },
      },
      {
        id: "versions",
        placement: "header",
        capability: "history",
        label: t("workbench.versions"),
        icon: <History />,
        onInvoke: () => session.history?.open(),
      },
      {
        id: "peer-cursors",
        placement: "header",
        capability: "presence",
        label: t("workbench.peerCursors"),
        icon: <MousePointer2 />,
        active: showPresence,
        onInvoke: () => setShowPresence((visible) => !visible),
      },
      {
        id: "agent-suggestions",
        placement: "header",
        capability: "open-agent",
        label: t("workbench.agentSuggestions"),
        icon: <Sparkles />,
        onInvoke: () => setSuggestionsOpen(true),
      },
      ...(session.state.conflictCount > 0 && session.state.saveStatus !== "conflict"
        ? [
            {
              id: "resolve-conflicts",
              placement: "header",
              capability: "resolve-conflicts",
              label: t("workbench.resolveConflicts"),
              icon: <CircleAlert />,
              onInvoke: () => session.conflicts?.open(),
            } as const,
          ]
        : []),
      {
        id: "retire",
        placement: "danger",
        capability: "retire-collaboration",
        label: t("workbench.retire"),
        icon: <UserRoundX />,
        onInvoke: () => setModeOpen(true),
      },
      {
        id: "leave",
        placement: "danger",
        capability: "leave",
        label: t("workbench.leave"),
        icon: <LogOut />,
        onInvoke: () => setLeaveOpen(true),
      },
    ],
    header: (
      <>
        {hasCanvasCapability(session, "presence") && (
          <CanvasPresenceRoster presence={presence} canFollow={canFollow} />
        )}
        {session.mentions && (
          <CanvasMentionNotice
            canvasId={editor.canvasId}
            epoch={epoch}
            adapter={session.mentions}
            open={(id) => {
              if (editor.locateNode(id)) session.comments?.open(id);
            }}
          />
        )}
      </>
    ),
    overlay: (
      <>
        <CanvasGenerationProgressLayer canvasId={editor.canvasId} epoch={epoch} />
        <CanvasPresenceLayer presence={presence} visible={showPresence} />
      </>
    ),
    dialogs: (
      <>
        {hasCanvasCapability(session, "open-agent") && (
          <CollaborationAgentSuggestions
            canvasId={editor.canvasId}
            epoch={epoch}
            open={suggestionsOpen}
            setOpen={setSuggestionsOpen}
            onApply={() => void connection.retrySync()}
          />
        )}
        <CollaborationDialogs
          session={session}
          modeOpen={modeOpen}
          setModeOpen={setModeOpen}
          historyOpen={historyOpen}
          setHistoryOpen={setHistoryOpen}
          commentNode={commentNode}
          setCommentNode={setCommentNode}
          conflictsOpen={conflictsOpen}
          setConflictsOpen={setConflictsOpen}
        />
        {hasCanvasCapability(session, "leave") && (
          <CanvasExitDialog
            kind="collaboration"
            open={leaveOpen}
            setOpen={setLeaveOpen}
            onConfirm={session.commands.leave}
          />
        )}
      </>
    ),
  };
  return (
    <EditableCanvasWorkbench
      session={session}
      controls={controls}
      shortcuts={shortcuts}
      extensions={[extension, sharing]}
      backTo={hasCanvasCapability(session, "retire-collaboration") ? personalPath : sharedPath}
    >
      {children}
    </EditableCanvasWorkbench>
  );
}
