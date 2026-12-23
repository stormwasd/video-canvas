import { useTranslation } from "react-i18next";
import { ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { MotionConfig } from "motion/react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import {
  createRiverTicket,
  pauseQueue,
  resumeQueue,
  saveQueueConcurrency,
} from "@/api/admin/queue";
import type { QueueInfo, SaveConcurrencyResult } from "@/api/admin/queue/type";
import { confirm } from "@/components/admin-ui/confirm-dialog";
import { LoadFailed } from "@/components/admin-ui/load-failed";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderHeading,
  PageHeaderTitle,
} from "@/components/admin-ui/page-header";
import { ReasonTooltip } from "@/components/admin-ui/reason-tooltip";
import { Reveal } from "@/components/admin-ui/reveal";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useAdminStore } from "@/store/admin";
import { errorMessage } from "@/utils/admin/errors";
import {
  appliedText,
  isQueueIdle,
  queueWriteDenyReason,
  riverUiDenyReason,
  saveFailedText,
  nextDraft,
  shownConcurrency,
  validateConcurrency,
} from "@/utils/admin/queue";
import { canManageInfra } from "@/utils/admin/role";

import { ReadOnlyNotice } from "../../shared";
import { useAliveRef } from "../../use-admin";
import { ChannelOccupancy } from "./channel-occupancy";
import { InstanceTable } from "./instance-table";
import { QueueCard } from "./queue-card";
import { ThroughputCard } from "./throughput-card";
import { QUEUE_POLL_MS, useQueueData } from "./use-queue-data";

/** 页面骨架：队列卡 + 各块表格的位置 */
function QueueSkeleton() {
  const { t } = useTranslation("admin");
  return (
    <div className="grid gap-3" aria-busy="true" aria-label={t("queue.loading")}>
      <Skeleton className="h-52" />
      <Skeleton className="h-40" />
      <Skeleton className="h-32" />
    </div>
  );
}

/**
 * 后台「任务队列」页（/admin/ai/queue）：看生成任务队列的积压、渠道名额占用、实例是否健康，
 * 并调整队列并发、暂停 / 恢复队列。一个生成任务从提交、查询到转存全程是同一个 job，占一个并发名额。设计稿见 docs/design/任务队列River。
 * - 读接口 admin 及以上；改并发、暂停 / 恢复、打开 River UI 仅 super_admin，其他角色这些控件禁用并说明原因；
 * - 页面可见时每 5 秒静默刷新，隐藏时暂停；滑杆草稿与服务端值分开保存，刷新不会覆盖正在拖动的滑杆；
 * - 单用户并发、排队倍数、排队超时不在这一页（在「注册设置」「用户管理」里），页面上也不放提示。
 * 请求错误的全局提示由拦截器弹，这里只处理状态与就地提示。
 */
export default function QueuePage() {
  const { t } = useTranslation("admin");
  const role = useAdminStore((state) => state.role);
  const canWrite = canManageInfra(role);
  const writeDeny = queueWriteDenyReason(canWrite, t);
  const riverDeny = riverUiDenyReason(canWrite, t);
  const aliveRef = useAliveRef();
  const { overview, throughput, patchQueue, reloadAll } = useQueueData();

  const [draft, setDraft] = useState<number | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState<SaveConcurrencyResult | null>(null);
  const [riverBusy, setRiverBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const data = overview.data;
  const idle = useMemo(() => (data ? isQueueIdle(data) : false), [data]);

  /** 保存并发；失败时回到服务端值，并在卡片里写明原因 */
  const save = async (queue: QueueInfo) => {
    const value = shownConcurrency(draft, queue.concurrency);
    const invalid = validateConcurrency(value, queue.hard_cap, t);
    setApplied(null);
    if (invalid) {
      setError(saveFailedText(invalid, queue.concurrency, t));
      setDraft(undefined);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const result = await saveQueueConcurrency(value);
      if (!aliveRef.current) return;
      patchQueue({ concurrency: result.concurrency });
      setDraft(undefined);
      setApplied(result);
      void overview.refreshSilently();
    } catch (cause) {
      if (!aliveRef.current) return;
      setDraft(undefined);
      setError(saveFailedText(errorMessage(cause, t("queue.requestFailed")), queue.concurrency, t));
    } finally {
      if (aliveRef.current) setSaving(false);
    }
  };

  /** 暂停前先确认（排队时间继续累计）；恢复直接执行 */
  const togglePause = async (queue: QueueInfo) => {
    if (!queue.paused) {
      await confirm({
        title: t("queue.pauseTitle"),
        description: t("queue.pauseDescription"),
        confirmLabel: t("queue.pause"),
        destructive: true,
        onConfirm: async () => {
          const result = await pauseQueue();
          patchQueue({ paused: result.paused });
          toast.warning(t("queue.pausedAll"));
          void overview.refreshSilently();
        },
      });
      return;
    }
    setToggling(true);
    try {
      const result = await resumeQueue();
      if (!aliveRef.current) return;
      patchQueue({ paused: result.paused });
      toast.success(t("queue.resumed"));
      void overview.refreshSilently();
    } catch {
      // 全局 toast 已弹，按钮状态由刷新校准
    } finally {
      if (aliveRef.current) setToggling(false);
    }
  };

  /** 换取 ticket 后在新标签页打开 River UI（同源相对地址） */
  const openRiver = async () => {
    setRiverBusy(true);
    try {
      const { url } = await createRiverTicket();
      const opened = window.open(url, "_blank");
      if (opened) opened.opener = null;
      else toast.error(t("queue.popupBlocked"));
    } catch {
      // 全局 toast 已弹
    } finally {
      if (aliveRef.current) setRiverBusy(false);
    }
  };

  /** 手动刷新两份数据 */
  const refresh = async () => {
    setRefreshing(true);
    try {
      await reloadAll();
    } finally {
      if (aliveRef.current) setRefreshing(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="h-full overflow-y-auto">
        <main className="px-4 py-6 lg:px-6">
          <PageHeader>
            <PageHeaderHeading>
              <PageHeaderTitle>{t("nav.queue")}</PageHeaderTitle>
              <p
                className={cn(
                  "text-muted-foreground mt-1 flex items-center gap-1.5 text-xs",
                  overview.stale && "text-amber-600 dark:text-amber-400",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "size-1.5 rounded-full",
                    overview.stale ? "bg-amber-500" : "bg-status-success",
                  )}
                />
                {overview.stale
                  ? t("screens.loadStale")
                  : t("queue.refreshInterval", { seconds: QUEUE_POLL_MS / 1000 })}
              </p>
            </PageHeaderHeading>
            <PageHeaderActions>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={t("screens.refresh")}
                      disabled={refreshing}
                      onClick={() => void refresh()}
                    />
                  }
                >
                  <RefreshCw className={cn(refreshing && "animate-spin")} />
                </TooltipTrigger>
                <TooltipContent>{t("screens.refresh")}</TooltipContent>
              </Tooltip>
              <ReasonTooltip reason={riverDeny}>
                <Button
                  variant="outline"
                  disabled={riverDeny !== null || riverBusy}
                  onClick={() => void openRiver()}
                >
                  {riverBusy ? <Loader2 className="animate-spin" /> : <ExternalLink />}
                  {t("queue.openRiver")}
                </Button>
              </ReasonTooltip>
            </PageHeaderActions>
          </PageHeader>

          {!canWrite && <ReadOnlyNotice className="mb-4" what={t("queue.readOnlyActions")} />}

          {overview.status === "loading" && <QueueSkeleton />}
          {overview.status === "error" && !data && (
            <LoadFailed onRetry={() => void overview.reload()} />
          )}
          {data && (
            <div className="grid gap-3">
              <Reveal>
                <QueueCard
                  queue={data.queue}
                  draft={draft}
                  saving={saving}
                  toggling={toggling}
                  denyReason={writeDeny}
                  error={error}
                  applied={
                    applied
                      ? appliedText(applied.applied_instances, applied.total_instances, t)
                      : null
                  }
                  onDraft={(value) => {
                    setError(null);
                    setApplied(null);
                    setDraft(nextDraft(value, data.queue.concurrency));
                  }}
                  onSave={() => void save(data.queue)}
                  onReset={() => setDraft(undefined)}
                  onTogglePause={() => void togglePause(data.queue)}
                />
              </Reveal>

              <Reveal index={1}>
                <ChannelOccupancy channels={data.channels} idle={idle} />
              </Reveal>

              <Reveal index={2}>
                <ThroughputCard
                  points={throughput.data}
                  status={throughput.status}
                  stale={throughput.stale}
                  onRetry={() => void throughput.reload()}
                />
              </Reveal>

              <Reveal index={3}>
                <InstanceTable instances={data.instances} now={overview.fetchedAt} />
              </Reveal>
            </div>
          )}
        </main>
      </div>
    </MotionConfig>
  );
}
