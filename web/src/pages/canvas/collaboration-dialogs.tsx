import i18n from "i18next";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogSession } from "@/components/dialog-session";
import { Button } from "@/components/ui/button";
import {
  hasCanvasCapability,
  type CanvasSession,
} from "@/components/canvas-workbench/canvas-session";

import { CanvasModeDialog } from "./chrome/canvas-mode-dialog";
import { CanvasCommentThread } from "./collaboration-comments";
import { CanvasVersionHistory } from "./collaboration-history";

/** 协作会话注册到工作台的弹窗内容。 */
export function CollaborationDialogs({
  session,
  modeOpen,
  setModeOpen,
  historyOpen,
  setHistoryOpen,
  commentNode,
  setCommentNode,
  conflictsOpen,
  setConflictsOpen,
}: {
  session: CanvasSession;
  /** 关闭协作弹窗。 */
  modeOpen: boolean;
  /** 更新关闭协作弹窗状态。 */
  setModeOpen: (open: boolean) => void;
  /** 版本活动弹窗。 */
  historyOpen: boolean;
  /** 更新版本活动弹窗状态。 */
  setHistoryOpen: (open: boolean) => void;
  /** 评论面板关联的节点。 */
  commentNode: string | null;
  /** 更新评论目标。 */
  setCommentNode: (nodeId: string | null) => void;
  /** 冲突处理面板。 */
  conflictsOpen: boolean;
  /** 更新冲突面板状态。 */
  setConflictsOpen: (open: boolean) => void;
}) {
  const { t } = useTranslation("collab");
  const { comments, history, mode, conflicts } = session;
  const surface = session.collaboration;
  const undoResult = conflicts?.undoResult ?? null;
  const conflictDrafts = useMemo(
    () =>
      conflicts?.drafts.filter((edit) => edit.expired || edit.rejected || edit.conflict?.length) ??
      [],
    [conflicts?.drafts],
  );
  const conflictDialogOpen = conflictsOpen && conflictDrafts.length > 0;
  /** 最后一笔移出列表后，保留正文直到关闭动画结束。 */
  const [lastConflictDrafts, setLastConflictDrafts] = useState(conflictDrafts);
  if (conflictDialogOpen && lastConflictDrafts !== conflictDrafts) {
    setLastConflictDrafts(conflictDrafts);
  }
  useEffect(() => {
    if (conflictsOpen && !conflictDialogOpen) setConflictsOpen(false);
  }, [conflictDialogOpen, conflictsOpen, setConflictsOpen]);
  if (!surface) return null;
  return (
    <>
      {mode && hasCanvasCapability(session, "retire-collaboration") && (
        <CanvasModeDialog
          canvasId={surface.canvasId}
          active={false}
          open={modeOpen}
          onOpenChange={setModeOpen}
          beforeConfirm={session.commands.saveNow}
          onChanged={surface.finishRetirement}
          adapter={mode}
        />
      )}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent
          variant="chrome"
          className="flex max-h-[min(88svh,720px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        >
          <DialogHeader className="border-chrome-border shrink-0 border-b px-6 py-5 pr-14">
            <DialogTitle className="text-lg font-semibold tracking-tight">
              {t("history.title")}
            </DialogTitle>
          </DialogHeader>
          {history && (
            <DialogSession open={historyOpen}>
              <CanvasVersionHistory
                canvasId={surface.canvasId}
                epoch={surface.epoch}
                adapter={history}
                openCopy={
                  hasCanvasCapability(session, "preview-history") ? surface.openCopy : undefined
                }
                locate={(id) => {
                  const located = surface.locateNode(id);
                  if (located) setHistoryOpen(false);
                  return located;
                }}
              />
            </DialogSession>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={commentNode !== null}
        onOpenChange={(open) => {
          if (!open) setCommentNode(null);
        }}
      >
        <DialogContent
          variant="chrome"
          className="flex max-h-[min(88svh,680px)] flex-col sm:max-w-lg"
        >
          <DialogHeader className="shrink-0 pr-8">
            <DialogTitle>{t("comments.title")}</DialogTitle>
            <DialogDescription>{t("comments.description")}</DialogDescription>
          </DialogHeader>
          {commentNode && comments && (
            <div className="min-h-0 overflow-y-auto">
              <CanvasCommentThread
                key={commentNode}
                canvasId={surface.canvasId}
                nodeId={commentNode}
                epoch={surface.epoch}
                adapter={comments}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={undoResult !== null}
        onOpenChange={(open) => {
          if (!open) conflicts?.dismissUndo();
        }}
      >
        <DialogContent
          variant="chrome"
          className="flex max-h-[min(88svh,680px)] flex-col sm:max-w-lg"
        >
          <DialogHeader className="shrink-0 pr-8">
            <DialogTitle>
              {undoResult?.redo ? t("undo.redoTitle") : t("undo.undoTitle")}
            </DialogTitle>
            <DialogDescription>
              {undoResult?.redo
                ? undoResult.undoes
                  ? t("undo.redoChecked")
                  : t("undo.redoEmpty")
                : undoResult?.undoes
                  ? t("undo.undoChecked")
                  : t("undo.undoEmpty")}
            </DialogDescription>
          </DialogHeader>
          {undoResult?.undoes && (
            <div className="min-h-0 space-y-2 overflow-y-auto text-sm">
              {undoResult.changes?.flatMap((change) =>
                (change.action
                  ? [change.action === "create" ? t("undo.restoreObject") : t("undo.deleteObject")]
                  : Object.keys(change.fields ?? {})
                ).map((field) => (
                  <p key={`${change.kind}:${change.id}:${field}`}>
                    {undoResult.redo ? t("undo.redone") : t("undo.undone")} · {field} · {change.id}
                  </p>
                )),
              )}
              {undoResult.skipped?.map((item) => (
                <p key={`${item.kind}:${item.id}:${item.field}`}>
                  {t("undo.kept")} · {item.field || t("undo.structural")} · {item.id}
                </p>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={conflictDialogOpen} onOpenChange={setConflictsOpen}>
        <DialogContent
          variant="chrome"
          className="flex max-h-[min(88svh,680px)] flex-col sm:max-w-lg"
        >
          <DialogHeader className="shrink-0 pr-8">
            <DialogTitle>{t("conflicts.title")}</DialogTitle>
            <DialogDescription>{t("conflicts.description")}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 space-y-3 overflow-y-auto p-px pr-2">
            {(conflictDialogOpen ? conflictDrafts : lastConflictDrafts).map(
              ({ batch, conflict, expired, rejected, origins, reviewRevision, draftValues }) => (
                <section
                  key={batch.opId}
                  className="bg-chrome-hover ring-chrome-border grid gap-3 rounded-lg p-3 text-sm ring-1"
                >
                  {rejected && <p>{t("conflicts.rejected", { count: batch.changes.length })}</p>}
                  {expired && !rejected && (
                    <p>{t("conflicts.expired", { count: batch.changes.length })}</p>
                  )}
                  {conflict?.map((item) => {
                    const draft =
                      draftValues?.[item.id]?.[item.field] ??
                      batch.changes.find((change) => change.id === item.id)?.fields?.[item.field];
                    return (
                      <div key={`${item.id}:${item.field}`} className="grid gap-1 break-all">
                        <strong>{item.field || t("conflicts.nodeOrEdge")}</strong>
                        {item.kind !== "edge" && surface.hasNode(item.id) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="w-fit"
                            disabled={!conflictDialogOpen}
                            onClick={() => {
                              setConflictsOpen(false);
                              surface.locateNode(item.id);
                            }}
                          >
                            {t("conflicts.locateNode")}
                          </Button>
                        )}
                        {item.field && (
                          <span>
                            {t("conflicts.origin")}
                            {"\u3000"}
                            {formatDraft(origins?.[item.id]?.[item.field])}
                          </span>
                        )}
                        <span>
                          {t("conflicts.latest")}
                          {"\u3000"}
                          {formatDraft(item.value)}
                        </span>
                        <span>
                          {t("conflicts.mine")}
                          {"\u3000"}
                          {formatDraft(draft)}
                        </span>
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      disabled={!conflictDialogOpen}
                      onClick={() => conflicts?.resolve(batch.opId, false)}
                    >
                      {t("conflicts.keepLatest")}
                    </Button>
                    <Button
                      disabled={!conflictDialogOpen}
                      onClick={() => conflicts?.resolve(batch.opId, true, reviewRevision)}
                    >
                      {t("conflicts.applyMine")}
                    </Button>
                  </div>
                </section>
              ),
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function formatDraft(value: unknown) {
  return typeof value === "string"
    ? value
    : (JSON.stringify(value) ?? i18n.t("collab:conflicts.none"));
}
