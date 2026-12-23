import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CanvasArchivePreviewDto } from "@/api/canvas/type";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/admin-ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/utils/requests/request";
import type { CanvasArchiveAdapter, CanvasSessionCommands } from "./canvas-session";

/** 错误提示：本地文案存 key，渲染时再翻译；接口返回的错误原样显示 */
type ArchiveError =
  | { key: "saveFirst" | "loadFailed" | "changed" | "failed" }
  | { message: string };

/** 失败原因转成错误提示：有 message 用 message，否则用兜底文案 key */
function toArchiveError(failure: unknown, fallback: "loadFailed" | "failed"): ArchiveError {
  return failure instanceof Error && failure.message
    ? { message: failure.message }
    : { key: fallback };
}

export function CanvasArchiveDialog({
  open,
  onOpenChange,
  saveNow,
  adapter,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  saveNow: CanvasSessionCommands["saveNow"];
  adapter: CanvasArchiveAdapter;
}) {
  const [impact, setImpact] = useState<CanvasArchivePreviewDto | null>(null);
  const [busy, setBusy] = useState(false);
  const { t } = useTranslation("editor");
  const [error, setError] = useState<ArchiveError | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const saveRef = useRef(saveNow);
  useEffect(() => {
    saveRef.current = saveNow;
  }, [saveNow]);
  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    const load = async () => {
      if (request.signal.aborted) return;
      try {
        if (!(await saveRef.current())) {
          if (request.signal.aborted) return;
          setLoadFailed(true);
          setError({ key: "saveFirst" });
          return;
        }
        if (request.signal.aborted) return;
        const preview = await adapter.preview(request.signal);
        if (!request.signal.aborted) setImpact(preview);
      } catch (failure) {
        if (request.signal.aborted) return;
        setLoadFailed(true);
        setError(toArchiveError(failure, "loadFailed"));
      }
    };
    queueMicrotask(() => void load());
    return () => request.abort();
  }, [adapter, attempt, open]);

  const close = () => {
    setImpact(null);
    setError(null);
    setLoadFailed(false);
    onOpenChange(false);
  };
  const confirm = async () => {
    if (busy || !impact) return;
    setBusy(true);
    setError(null);
    try {
      if (!(await saveRef.current())) {
        setError({ key: "saveFirst" });
        return;
      }
      await adapter.archive(impact);
      close();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409 && failure.code === 30002) {
        setImpact(null);
        setAttempt((count) => count + 1);
        setError({ key: "changed" });
      } else {
        setError(toArchiveError(failure, "failed"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && !busy && close()}>
      <AlertDialogContent surface="glass" className="rounded-2xl [corner-shape:squircle]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("archive.title")}</AlertDialogTitle>
          <AlertDialogDescription>
            {impact
              ? t("archive.impact", {
                  title: impact.title,
                  revision: impact.revision,
                  editors: impact.editors,
                  viewers: impact.viewers,
                })
              : loadFailed
                ? t("archive.needImpact")
                : t("archive.loading")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {"message" in error ? error.message : t(`archive.errors.${error.key}`)}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("archive.cancel")}</AlertDialogCancel>
          {loadFailed ? (
            <Button
              onClick={() => {
                setError(null);
                setLoadFailed(false);
                setAttempt((count) => count + 1);
              }}
            >
              {t("archive.reload")}
            </Button>
          ) : (
            <AlertDialogAction
              variant="destructive"
              disabled={busy || !impact}
              onClick={() => void confirm()}
            >
              {busy ? t("archive.archiving") : t("archive.confirm")}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
