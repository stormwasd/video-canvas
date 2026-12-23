import { useEffect, useState } from "react";
import { useReactFlow } from "@xyflow/react";
import { History, LoaderCircle } from "lucide-react";
import { useTranslation } from "react-i18next";

import { GLASS_POPUP } from "@/components/admin-ui/glass";
import { useFocusNode } from "@/components/canvas-editor/use-focus-node";
import { DialogSession } from "@/components/dialog-session";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatDate } from "@/i18n/format";
import { useLocale } from "@/i18n/use-locale";
import { cn } from "@/lib/utils";
import type { CanvasEdge, CanvasNode } from "@/types";

/** 任务状态的颜色；文案在 editor:taskHistory.status.<状态> */
const STATUS_TONE = {
  pending: "text-muted-foreground",
  queued: "text-muted-foreground",
  running: "text-status-running",
  finalizing: "text-status-running",
  succeeded: "text-status-success",
  failed: "text-destructive",
  canceled: "text-muted-foreground",
  expired: "text-destructive",
} as const;

/** 任务种类 → 文案 key（editor:taskHistory.kind.<key>） */
const KIND = {
  video: "video",
  image: "image",
  audio: "audio",
  text: "text",
  "storyboard-split": "storyboardSplit",
  "character-voice": "characterVoice",
} as const;

const TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};

/** 任务抽屉仅消费会话允许展示的字段。 */
export type CanvasTaskRow = {
  /** 列表键，跨任务类型唯一。 */
  key: string;
  /** 可定位的画布节点 ID。 */
  nodeId: string;
  /** 任务种类。 */
  kind: string;
  /** 服务端任务状态。 */
  status: string;
  /** ISO 时间。 */
  timestamp: string;
  /** 会话授权展示的补充文本。 */
  detail?: string;
  privateDetail?: string;
  /** 只在账户授权范围内提供的积分。 */
  credits?: number;
};

export type CanvasTasksAdapter = {
  list: (signal?: AbortSignal) => Promise<CanvasTaskRow[]>;
  canShowDetails: boolean;
  refresh: (signal?: AbortSignal) => Promise<void>;
  subscribe?: (signal: AbortSignal, onChange: (rows: CanvasTaskRow[]) => void) => () => void;
};

export function TaskHistoryList({
  rows,
  loading,
  retry,
  onPicked,
  canShowDetails,
}: {
  rows: CanvasTaskRow[];
  loading: boolean;
  retry?: () => void;
  onPicked: () => void;
  canShowDetails: boolean;
}) {
  const { getNode } = useReactFlow<CanvasNode, CanvasEdge>();
  const focusNode = useFocusNode();
  const { t } = useTranslation("editor");
  const { locale } = useLocale();

  if (rows.length === 0 || retry) {
    return (
      <div
        role="status"
        className="text-muted-foreground flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-sm"
      >
        {retry ? (
          <>
            <span>{t("taskHistory.loadFailed")}</span>
            <Button variant="outline" onClick={retry}>
              {t("taskHistory.retry")}
            </Button>
          </>
        ) : loading ? (
          <>
            <LoaderCircle className="size-4 animate-spin" />
            {t("taskHistory.loading")}
          </>
        ) : (
          <>
            <History className="size-8 opacity-40" />
            {t("taskHistory.empty")}
          </>
        )}
      </div>
    );
  }

  return (
    <ul className="flex min-h-0 flex-col gap-1 overflow-y-auto px-2 pb-4">
      {rows.map((row) => {
        const node = getNode(row.nodeId);
        const status = Object.hasOwn(STATUS_TONE, row.status)
          ? (row.status as keyof typeof STATUS_TONE)
          : undefined;
        const kind = Object.hasOwn(KIND, row.kind)
          ? KIND[row.kind as keyof typeof KIND]
          : undefined;
        const time = new Date(row.timestamp);
        return (
          <li key={row.key}>
            <button
              type="button"
              disabled={!node}
              className="hover:bg-accent focus-visible:bg-accent flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm outline-none disabled:opacity-60"
              onClick={() => {
                if (focusNode(row.nodeId)) onPicked();
              }}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate font-medium">
                  {node?.data.label ?? t("taskHistory.deletedNode")}
                  <span className="text-muted-foreground ml-1.5 text-xs font-normal">
                    {kind ? t(`taskHistory.kind.${kind}`) : row.kind}
                  </span>
                </span>
                <span className="text-muted-foreground truncate text-xs">
                  {[
                    Number.isFinite(time.getTime())
                      ? formatDate(time, locale, TIME_OPTIONS)
                      : undefined,
                    row.detail,
                    canShowDetails ? row.privateDetail : undefined,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-0.5 text-xs">
                <span className={cn("font-medium", status && STATUS_TONE[status])}>
                  {status ? t(`taskHistory.status.${status}`) : t("taskHistory.unknownStatus")}
                </span>
                {canShowDetails && row.credits !== undefined && (
                  <span className="text-muted-foreground font-mono tabular-nums">
                    {t("taskHistory.credits", { count: row.credits })}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function CanvasTaskHistory({
  open,
  onOpenChange,
  adapter,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  adapter: CanvasTasksAdapter;
}) {
  const [result, setResult] = useState<{
    adapter: CanvasTasksAdapter;
    status: "loading" | "ready" | "failed";
    rows: CanvasTaskRow[];
  }>();
  const [retryAdapter, setRetryAdapter] = useState<{ adapter: CanvasTasksAdapter }>();

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let receivedUpdate = false;
    setResult({ adapter, status: "loading", rows: [] });
    const load = async () => {
      try {
        if (retryAdapter?.adapter === adapter) await adapter.refresh(controller.signal);
        controller.signal.throwIfAborted();
        const nextRows = await adapter.list(controller.signal);
        if (controller.signal.aborted || receivedUpdate) return;
        setResult({ adapter, status: "ready", rows: nextRows });
      } catch {
        if (!controller.signal.aborted && !receivedUpdate)
          setResult({ adapter, status: "failed", rows: [] });
      }
    };
    void load();
    const unsubscribe = adapter.subscribe?.(controller.signal, (nextRows) => {
      if (controller.signal.aborted) return;
      receivedUpdate = true;
      setResult({ adapter, status: "ready", rows: nextRows });
    });
    return () => {
      controller.abort();
      unsubscribe?.();
    };
  }, [adapter, open, retryAdapter]);

  const visible = result?.adapter === adapter ? result : undefined;
  const { t } = useTranslation("editor");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className={cn(GLASS_POPUP, "border-chrome-border w-96 gap-0 sm:max-w-96")}
      >
        <SheetHeader>
          <SheetTitle>{t("taskHistory.title")}</SheetTitle>
          <SheetDescription className="sr-only">{t("taskHistory.description")}</SheetDescription>
        </SheetHeader>
        <DialogSession open={open}>
          <TaskHistoryList
            rows={visible?.rows ?? []}
            loading={visible?.status === "loading" || (open && !visible)}
            onPicked={() => onOpenChange(false)}
            canShowDetails={adapter.canShowDetails}
            retry={visible?.status === "failed" ? () => setRetryAdapter({ adapter }) : undefined}
          />
        </DialogSession>
      </SheetContent>
    </Sheet>
  );
}
