import { useCallback, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { CanvasEditor } from "@/components/canvas-editor/canvas-editor";
import { CanvasGenerationProgressLayer } from "@/components/canvas-editor/collaboration-presence";
import { CanvasWorkbench } from "@/components/canvas-workbench/canvas-workbench";
import { CanvasSessionEnded } from "@/components/canvas-workbench/canvas-session-ended";
import { CanvasSessionProvider } from "@/components/canvas-workbench/canvas-session";
import { CanvasViewerControls } from "@/components/canvas-workbench/canvas-viewer-controls";
import { usePageTitle } from "@/hooks/use-page-title";
import { useSharedCanvasSession } from "@/hooks/use-shared-canvas-session";
import { canvasPageTitle } from "@/utils/page-title";
import { getCanvasTitle } from "@/utils/canvas/title-cache";

import { CanvasEntrance } from "./canvas-loader";

const back = "/canvases?scope=shared-canvas";

export default function SharedCanvasReader() {
  const { id = "" } = useParams();
  return <CanvasReader key={id} id={id} />;
}

function CanvasReader({ id }: { id: string }) {
  const { t } = useTranslation("collab");
  const navigate = useNavigate();
  const { session, error, refresh } = useSharedCanvasSession(id, () =>
    navigate(back, { replace: true }),
  );
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const openShortcuts = useCallback(() => setShortcutsOpen(true), []);
  usePageTitle(canvasPageTitle(session?.state.title ?? t("shared.title")));
  const viewer = session?.viewer;
  const termination = session?.state.termination;
  if (termination)
    return (
      <CanvasSessionEnded termination={termination} back={{ to: back, label: t("shared.back") }} />
    );
  if (error && (!session || !viewer))
    return (
      <main className="grid h-svh place-content-center justify-items-center gap-4 px-4 text-center">
        <p role="status">
          {error === "access" && t("shared.noAccess")}
          {error === "network" && t("shared.loadFailed")}
        </p>
        <div className="flex items-center gap-2">
          <Button variant="ghost" nativeButton={false} render={<Link to={back} />}>
            {t("shared.back")}
          </Button>
          {error && (
            <Button variant="outline" onClick={refresh}>
              {t("shared.refresh")}
            </Button>
          )}
        </div>
      </main>
    );
  return (
    <CanvasEntrance
      title={session?.state.title ?? getCanvasTitle(id)}
      ready={!!session && !!viewer}
    >
      {session && viewer && (
        <CanvasSessionProvider value={session}>
          <CanvasEditor
            graphAdapter={session.graph}
            gpuOverview={viewer.live && !!session.state.epoch}
            projectionOverlay={(minimap, setMinimap) => (
              <SharedCanvasWorkbench
                session={session}
                id={id}
                error={error}
                minimap={minimap}
                setMinimap={setMinimap}
                onOpenShortcuts={openShortcuts}
                shortcuts={{ open: shortcutsOpen, onOpenChange: setShortcutsOpen }}
                viewer={viewer}
              />
            )}
          />
        </CanvasSessionProvider>
      )}
    </CanvasEntrance>
  );
}

function SharedCanvasWorkbench({
  session,
  id,
  error,
  minimap,
  setMinimap,
  onOpenShortcuts,
  shortcuts,
  viewer,
}: {
  session: NonNullable<ReturnType<typeof useSharedCanvasSession>["session"]>;
  id: string;
  error: "access" | "revoked" | "network" | null;
  minimap: boolean;
  setMinimap: (open: boolean) => void;
  onOpenShortcuts: () => void;
  shortcuts: { open: boolean; onOpenChange: (open: boolean) => void };
  viewer: NonNullable<NonNullable<ReturnType<typeof useSharedCanvasSession>["session"]>["viewer"]>;
}) {
  const { t } = useTranslation("collab");
  const progress: ReactNode =
    viewer.live && session.state.epoch ? (
      <CanvasGenerationProgressLayer canvasId={id} epoch={session.state.epoch} />
    ) : undefined;
  return (
    <CanvasWorkbench
      onOpenShortcuts={onOpenShortcuts}
      shortcuts={shortcuts}
      minimap={minimap}
      onMinimapChange={setMinimap}
      header={{
        back: { to: back, label: t("shared.back"), tooltip: true },
        below: error === "network" && (
          <span
            role="status"
            className="bg-background text-muted-foreground rounded-full px-3 py-1 text-sm"
          >
            {t("shared.refreshFailed")}
          </span>
        ),
      }}
      extensions={[{ id: "shared-controls", header: <CanvasViewerControls />, overlay: progress }]}
    />
  );
}
