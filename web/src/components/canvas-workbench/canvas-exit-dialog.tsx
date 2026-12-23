import { useRef, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/admin-ui/alert-dialog";

export function CanvasExitDialog({
  kind,
  open,
  setOpen,
  onConfirm,
  trigger,
}: {
  /** 退出协作还是退出共享，文案在 editor:exit.<kind> */
  kind: "collaboration" | "sharing";
  open: boolean;
  setOpen: (open: boolean) => void;
  onConfirm: () => Promise<void>;
  trigger?: ReactElement;
}) {
  const { t } = useTranslation("editor");
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  // null 没有错误；"" 表示没有具体原因，显示兜底文案
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      setOpen(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!pending.current) {
          setError(null);
          setOpen(next);
        }
      }}
    >
      {trigger && <AlertDialogTrigger render={trigger} />}
      <AlertDialogContent surface="glass" className="rounded-2xl [corner-shape:squircle]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t(`exit.${kind}.title`)}</AlertDialogTitle>
          <AlertDialogDescription>{t(`exit.${kind}.description`)}</AlertDialogDescription>
        </AlertDialogHeader>
        {error !== null && (
          <p role="alert" className="text-destructive text-sm">
            {error || t("exit.failed")}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("exit.cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={busy} onClick={() => void confirm()}>
            {busy ? t(`exit.${kind}.busy`) : t(`exit.${kind}.confirm`)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
