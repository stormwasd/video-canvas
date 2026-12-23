import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, CloudAlert, LoaderCircle, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";

import { DURATION, EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { SaveStatus } from "@/utils/canvas/save-status";

import { CanvasTitle } from "./canvas-title";

// 状态文案：协作同步在 editor:identity.sync.<状态>，个人保存在 editor:identity.save.<状态>

/**
 * 保存状态：正在保存转圈（连续编辑期间一直保持，不来回闪），保存好的字 2 秒后收起只留勾，失败标红可点重试。
 * 调用方以 status 作 key，状态一变就重挂，收起的计时从头算。
 */
function SaveIndicator({
  status,
  onSave,
  onOpenConflicts,
  syncing,
}: {
  status: SaveStatus;
  onSave?: () => void;
  onOpenConflicts?: () => void;
  syncing: boolean;
}) {
  const { t } = useTranslation("editor");
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    if (status !== "saved" || syncing) return;
    const timer = window.setTimeout(() => setQuiet(true), 2000);
    return () => window.clearTimeout(timer);
  }, [status, syncing]);

  const Icon =
    status === "saving" || status === "loading"
      ? LoaderCircle
      : status === "error"
        ? CloudAlert
        : status === "conflict"
          ? RefreshCw
          : Check;
  const error = status === "error";
  const action = error ? onSave : status === "conflict" ? onOpenConflicts : undefined;
  const Indicator = action ? "button" : "span";
  const text = syncing ? t(`identity.sync.${status}`) : t(`identity.save.${status}`);

  return (
    <Indicator
      type={action ? "button" : undefined}
      role={action ? undefined : "status"}
      aria-label={status === "conflict" && action ? t("identity.openConflicts") : undefined}
      title={text}
      onClick={action}
      className={cn(
        "text-muted-foreground flex h-8 shrink-0 items-center gap-1.5 rounded-full pr-2.5 pl-1.5 text-xs transition-colors @max-[15rem]:pr-1.5",
        action &&
          "hover:bg-chrome-hover focus-visible:ring-ring cursor-pointer focus-visible:ring-2",
        error && "text-destructive hover:bg-destructive/10",
      )}
    >
      <Icon className={cn("size-3.5 shrink-0", status === "saving" && "animate-spin")} />
      <AnimatePresence>
        {!quiet && (
          <motion.span
            key={status}
            initial={{ opacity: 0, width: 0 }}
            animate={{ opacity: 1, width: "auto" }}
            exit={{ opacity: 0, width: 0 }}
            transition={{ duration: DURATION.slow, ease: EASE_OUT }}
            className="overflow-hidden whitespace-nowrap @max-[15rem]:sr-only"
          >
            {text}
          </motion.span>
        )}
      </AnimatePresence>
    </Indicator>
  );
}

/** 公共名称与保存状态，交互由当前会话提供。 */
export function CanvasIdentity({
  title,
  rename,
  status,
  save,
  openConflicts,
  syncing = false,
}: {
  title: string;
  rename?: (title: string) => Promise<boolean> | void;
  status?: SaveStatus;
  save?: () => void;
  openConflicts?: () => void;
  syncing?: boolean;
}) {
  return (
    <>
      <CanvasTitle title={title} onRename={rename} readOnly={!rename} />
      {status && (
        <SaveIndicator
          key={status}
          status={status}
          onSave={save}
          onOpenConflicts={openConflicts}
          syncing={syncing}
        />
      )}
    </>
  );
}
