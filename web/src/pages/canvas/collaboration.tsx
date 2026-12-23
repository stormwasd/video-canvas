import { ReactFlowProvider } from "@xyflow/react";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useParams } from "react-router";

import { CanvasEditor } from "@/components/canvas-editor/canvas-editor";
import { CanvasSessionEnded } from "@/components/canvas-workbench/canvas-session-ended";
import { Button } from "@/components/ui/button";
import {
  useCanvasCollaboration,
  useCanvasCollaborationSnapshot,
  type CanvasCollaborationSnapshot,
} from "@/hooks/use-canvas-collaboration";
import { canvasPageTitle } from "@/utils/page-title";
import { getCanvasTitle } from "@/utils/canvas/title-cache";
import { CanvasRoomPresence } from "@/utils/ws/canvas-presence";

import { CanvasEntrance } from "./canvas-loader";
import { buildAddNodeItems } from "@/components/canvas-workbench/add-node-items";
import { CollaborationWorkbench, personalPath, sharedPath } from "./collaboration-workbench";
import { useEditableCanvasShortcuts } from "./editable-canvas-workbench";

const noLegacyConflict = () => undefined;

export default function CollaborationPage() {
  const { id } = useParams();
  return id ? <OpenCollaboration key={id} id={id} /> : null;
}

function OpenCollaboration({ id }: { id: string }) {
  const { t } = useTranslation("collab");
  const { snapshot, error, retry } = useCanvasCollaborationSnapshot(id);
  const [entranceCancelled, setEntranceCancelled] = useState(false);
  if (snapshot?.role === "viewer")
    return <Navigate replace to={`/canvas/${snapshot.canvas.id}/reader`} />;
  if (!error)
    return (
      <CanvasEntrance
        title={snapshot?.canvas.title ?? getCanvasTitle(id)}
        ready={!!snapshot}
        cancelled={entranceCancelled}
      >
        {snapshot && (
          <CollaborativeWorkspace
            key={snapshot.epoch}
            snapshot={snapshot}
            setEntranceCancelled={setEntranceCancelled}
          />
        )}
      </CanvasEntrance>
    );
  return (
    <main className="grid h-svh place-content-center justify-items-center gap-3 px-4 text-center">
      <p role="status">{error === "access" ? t("page.inaccessible") : t("page.openFailed")}</p>
      {error === "network" && <Button onClick={retry}>{t("page.reconnect")}</Button>}
      {error && (
        <Link className="text-sm underline underline-offset-4" to={sharedPath}>
          {t("page.backToList")}
        </Link>
      )}
    </main>
  );
}

function CollaborativeWorkspace({
  snapshot,
  setEntranceCancelled,
}: {
  snapshot: CanvasCollaborationSnapshot;
  setEntranceCancelled: (cancelled: boolean) => void;
}) {
  const { t } = useTranslation("collab");
  const shortcuts = useEditableCanvasShortcuts();
  const collaboration = useCanvasCollaboration(snapshot);
  const { role, terminalSession, graph, workbench } = collaboration;
  const termination = terminalSession?.state.termination;
  useLayoutEffect(() => setEntranceCancelled(!!termination), [termination, setEntranceCancelled]);
  const presence = useMemo(
    () => new CanvasRoomPresence(snapshot.canvas.id, snapshot.epoch),
    [snapshot.canvas.id, snapshot.epoch],
  );
  const view = useMemo(
    () => ({
      onLocalViewChange: presence.stopFollowing,
      isFollowing: () => presence.getFollowing() !== null,
    }),
    [presence],
  );
  useEffect(() => {
    if (termination || !workbench)
      document.title = canvasPageTitle(role ? graph.title : t("page.inaccessibleTitle"));
  }, [graph.title, role, termination, workbench, t]);
  if (role === "viewer") return <Navigate replace to={`/canvas/${snapshot.canvas.id}/reader`} />;
  if (termination) {
    const owner = snapshot.role === "owner";
    const canvasPath = `/canvas/${encodeURIComponent(snapshot.canvas.id)}`;
    return (
      <CanvasSessionEnded
        termination={termination}
        back={{ to: owner ? personalPath : sharedPath, label: t("page.backToList") }}
        reopen={{
          to: owner ? canvasPath : `${canvasPath}/reader`,
          label: owner ? t("page.reopen") : t("page.continueViewing"),
        }}
      />
    );
  }
  if (!workbench) return null;
  return (
    <ReactFlowProvider>
      <CanvasEditor
        canvas={snapshot.canvas}
        graphAdapter={graph}
        gpuOverview
        view={view}
        recovery={null}
        menuItems={buildAddNodeItems}
        onConflict={noLegacyConflict}
        onOpenShortcuts={shortcuts.openShortcuts}
        sessionHost={
          <CollaborationWorkbench
            connection={workbench}
            presence={presence}
            shortcuts={shortcuts}
          />
        }
      />
    </ReactFlowProvider>
  );
}
