import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CanvasModePreviewDto } from "@/api/canvas/type";
import type { CanvasModeAdapter } from "@/components/canvas-workbench/canvas-session";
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
import { ApiError } from "@/utils/requests/request";

/** 弹窗里的错误：本地提示存 key，渲染时再翻译；接口返回的错误原样显示 */
type ModeError =
  | { key: "impactLoadFailed" | "syncFirst" | "changed" | "switchFailed" }
  | { text: string };

const errorOf = (failure: unknown, key: "impactLoadFailed" | "switchFailed"): ModeError =>
  failure instanceof Error ? { text: failure.message } : { key };

export function CanvasModeDialog({
  canvasId,
  active,
  open,
  onOpenChange,
  beforeConfirm,
  onChanged,
  adapter,
}: {
  canvasId: string;
  active: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  beforeConfirm?: () => Promise<boolean>;
  onChanged: () => void;
  adapter: CanvasModeAdapter;
}) {
  const [impact, setImpact] = useState<CanvasModePreviewDto | null>(null);
  const [busy, setBusy] = useState(false);
  const { t } = useTranslation("collab");
  const [error, setError] = useState<ModeError | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let current = true;
    void adapter.preview(active).then(
      (result) => {
        if (current) setImpact(result);
      },
      (failure: unknown) => {
        if (current) setError(errorOf(failure, "impactLoadFailed"));
      },
    );
    return () => {
      current = false;
    };
  }, [adapter, open, canvasId, active, attempt]);

  const close = () => {
    setImpact(null);
    setError(null);
    onOpenChange(false);
  };

  const confirm = async () => {
    if (busy || !impact) return;
    setBusy(true);
    setError(null);
    try {
      if (beforeConfirm && !(await beforeConfirm())) {
        setError({ key: "syncFirst" });
        return;
      }
      await adapter.set(impact.revision, active, impact.preview);
      close();
      onChanged();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409 && failure.code === 30002) {
        setImpact(null);
        setAttempt((count) => count + 1);
        setError({ key: "changed" });
      } else {
        setError(errorOf(failure, "switchFailed"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && !busy && close()}>
      <AlertDialogContent surface="glass" className="rounded-2xl [corner-shape:squircle]">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {active ? t("mode.enableTitle") : t("mode.disableTitle")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {impact
              ? t("mode.impact", {
                  title: impact.title,
                  revision: impact.revision,
                  editors: impact.editors,
                  viewers: impact.viewers,
                  detail: active ? t("mode.enableImpact") : t("mode.disableImpact"),
                })
              : error
                ? t("mode.impactRequired")
                : t("mode.impactLoading")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {"key" in error ? t(`mode.${error.key}`) : error.text}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("mode.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant={active ? "default" : "destructive"}
            disabled={busy || !impact}
            onClick={() => void confirm()}
          >
            {busy
              ? t("mode.processing")
              : active
                ? t("mode.confirmEnable")
                : t("mode.confirmDisable")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
