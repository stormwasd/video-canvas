import { Users } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type {
  CanvasSession,
  CanvasSharingAdapter,
} from "@/components/canvas-workbench/canvas-session";
import type { CanvasWorkbenchExtension } from "@/components/canvas-workbench/workbench-extension";
import { DramaShareDialog } from "@/pages/drama/share-dialog";
import { CanvasModeDialog } from "./chrome/canvas-mode-dialog";

export function useCanvasSharingExtension({
  canvasId,
  session,
  transferred,
  collaborationStarted,
}: {
  canvasId: string;
  session: CanvasSession;
  transferred: () => void;
  collaborationStarted?: () => void;
}): CanvasWorkbenchExtension {
  const { t } = useTranslation("collab");
  const [share, setShare] = useState<{ open: boolean; adapter: CanvasSharingAdapter }>();
  const [modeOpen, setModeOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const opening = useRef(false);
  const prepare = async (open: () => Promise<void>) => {
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    try {
      await open();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("sharing.versionLoadFailed"));
    } finally {
      opening.current = false;
      setBusy(false);
    }
  };
  const canShare = session.state.capabilities.has("share") && !session.state.ended;
  return {
    id: "sharing",
    actions: [
      {
        id: "share",
        label: t("sharing.share"),
        placement: "menu",
        capability: "share",
        icon: <Users />,
        disabled: () => busy || !!share?.open,
        onInvoke: () =>
          prepare(async () => {
            const adapter = await session.prepareSharing?.(canvasId);
            if (adapter) setShare({ open: true, adapter });
          }),
      },
      ...(collaborationStarted && session.mode
        ? [
            {
              id: "enable-collaboration",
              label: t("sharing.enableCollaboration"),
              placement: "menu",
              capability: "share",
              icon: <Users />,
              disabled: () => busy || modeOpen,
              onInvoke: () =>
                prepare(async () => {
                  if (!(await session.commands.saveNow())) throw new Error(t("sharing.saveFirst"));
                  setModeOpen(true);
                }),
            } as const,
          ]
        : []),
    ],
    dialogs: canShare && (
      <>
        {share && (
          <DramaShareDialog
            id={canvasId}
            title={session.state.title}
            canvasAdapter={share.adapter}
            transferred={transferred}
            open={share.open}
            onClose={() => setShare({ ...share, open: false })}
            onExited={() => setShare((current) => (current?.open ? current : undefined))}
          />
        )}
        {session.mode && collaborationStarted && (
          <CanvasModeDialog
            canvasId={canvasId}
            active
            open={modeOpen}
            onOpenChange={setModeOpen}
            beforeConfirm={session.commands.saveNow}
            adapter={session.mode}
            onChanged={collaborationStarted}
          />
        )}
      </>
    ),
  };
}
