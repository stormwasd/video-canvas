import { useNodesData, useStore } from "@xyflow/react";
import { useTranslation } from "react-i18next";
import { Download, Loader2 } from "lucide-react";
import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { DialogSession } from "@/components/dialog-session";
import { emptyTimeline } from "@/components/timeline-editor/model";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { CanvasNode } from "@/types";
import { cutSummary } from "@/utils/canvas/cut-timeline";
import { useCanvasReadOnly } from "@/utils/canvas/read-only";
import { useCanvasEditor } from "./editor-api";
import { useCutExport } from "./use-cut-export";
import { useSelectNode } from "./use-focus-node";

const Workspace = lazy(() => import("./cut-workspace"));
const EMPTY = emptyTimeline();
const CutEditors = createContext<{ enter: (id: string) => void; busy: ReadonlySet<string> } | null>(
  null,
);

export function useCutEditor() {
  return useContext(CutEditors);
}

export function CutEditorProvider({ children }: { children: ReactNode }) {
  const readOnly = useCanvasReadOnly();
  const selectNode = useSelectNode();
  const [session, setSession] = useState<{ id: string; open: boolean } | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const ids = useStore(
    (state) =>
      state.nodes.flatMap((node) =>
        node.type === "canvas" && node.data.kind === "cut" ? [node.id] : [],
      ),
    (left, right) => left.length === right.length && left.every((id, index) => id === right[index]),
  );
  const onBusy = useCallback((id: string, next: boolean) => {
    setBusy((previous) => {
      if (previous.has(id) === next) return previous;
      const changed = new Set(previous);
      if (next) changed.add(id);
      else changed.delete(id);
      return changed;
    });
  }, []);
  const enter = (id: string) => {
    if (!readOnly) selectNode(id);
    setSession({ id, open: true });
  };
  const close = () => setSession((current) => current && { ...current, open: false });
  return (
    <CutEditors.Provider value={{ enter, busy }}>
      {children}
      {ids.map((id) => (
        <CutEditor
          key={id}
          id={id}
          open={session?.id === id ? session.open : null}
          readOnly={readOnly}
          close={close}
          onBusy={onBusy}
        />
      ))}
    </CutEditors.Provider>
  );
}

function CutSaveState() {
  const { t } = useTranslation("canvas");
  const { saveStatus, saveNow } = useCanvasEditor();
  const labels = {
    saving: t("cutEditor.saving"),
    saved: t("cutEditor.saved"),
    loading: t("cutEditor.loading"),
    error: t("cutEditor.error"),
    conflict: t("cutEditor.conflict"),
    ended: t("cutEditor.ended"),
  };
  return (
    <button
      className="text-muted-foreground max-sm:hidden shrink-0 text-xs"
      disabled={saveStatus !== "error"}
      onClick={() => void saveNow()}
    >
      {labels[saveStatus]}
    </button>
  );
}

function CutEditor({
  id,
  open,
  readOnly,
  close,
  onBusy,
}: {
  id: string;
  open: boolean | null;
  readOnly: boolean;
  close: () => void;
  onBusy: (id: string, busy: boolean) => void;
}) {
  const { t } = useTranslation("canvas");
  const exportCut = useCutExport(id, readOnly);
  const node = useNodesData<CanvasNode>(open === null ? [] : [id])[0];
  const busy = exportCut.busy;
  useEffect(() => {
    if (!busy) return;
    onBusy(id, true);
    return () => onBusy(id, false);
  }, [id, busy, onBusy]);
  if (open === null || node?.data.kind !== "cut") return null;
  const timeline = node.data.timeline ?? EMPTY;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent
        data-cut-editor=""
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        showCloseButton={false}
        className="nokey nodrag nopan nowheel bg-background flex h-dvh max-w-full flex-col gap-2 rounded-none p-3 sm:max-w-full"
      >
        <header className="flex items-center gap-3">
          <DialogClose render={<Button variant="outline" size="sm" />}>
            {t("cutEditor.backToCanvas")}
          </DialogClose>
          <DialogTitle className="min-w-0 flex-1 truncate">{node.data.label}</DialogTitle>
          {exportCut.enabled && <CutSaveState />}
          {exportCut.enabled && (
            <Button
              size="sm"
              disabled={!cutSummary(timeline).count || busy}
              onClick={() => void exportCut.submit(timeline)}
            >
              {busy ? (
                <Loader2 className="animate-spin motion-reduce:animate-none" />
              ) : (
                <Download />
              )}
              {busy ? t("cutEditor.exporting") : t("cutEditor.export")}
            </Button>
          )}
        </header>
        <DialogSession open={open}>
          <Suspense fallback={<span>{t("cutEditor.opening")}</span>}>
            <Workspace id={id} timeline={timeline} readOnly={readOnly} active={open} />
          </Suspense>
        </DialogSession>
      </DialogContent>
    </Dialog>
  );
}
