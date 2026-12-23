import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ClipboardList } from "lucide-react";

import type { ChannelOption } from "@/api/admin/ai/type.d";
import {
  getAdminFilingBatch,
  getFilingChannelStats,
  type FilingBatch,
  type FilingChannelStats,
} from "@/api/virtual-human/filing-batch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/admin-ui/dialog";
import { Notice } from "@/components/admin-ui/notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FilingResultRows } from "@/components/virtual-human/filing-records";
import { ApiError } from "@/utils/requests/request";
import { formatFilingDuration } from "@/utils/virtual-human/filing-batch";

type FilingChannel = Pick<ChannelOption, "key" | "name">;

export function FilingBatchDiagnostics({ channels }: { channels: FilingChannel[] }) {
  const { t } = useTranslation("admin");
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="outline" />}>
        <ClipboardList aria-hidden="true" />
        {t("ai.filingDiagnostics")}
      </DialogTrigger>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-4 sm:max-w-2xl">
        <DialogHeader className="pr-8">
          <DialogTitle>{t("ai.filingDiagnostics")}</DialogTitle>
          <DialogDescription>{t("ai.filingDescription")}</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="batch" className="min-h-0 gap-3">
          <TabsList aria-label="备案诊断视图" className="shrink-0">
            <TabsTrigger value="batch">{t("ai.batchLookup")}</TabsTrigger>
            <TabsTrigger value="channels">{t("ai.channelStats")}</TabsTrigger>
          </TabsList>
          <TabsContent value="batch" keepMounted className="min-h-0 overflow-y-auto">
            <FilingBatchLookup />
          </TabsContent>
          <TabsContent value="channels" className="min-h-0 overflow-y-auto">
            <FilingChannelStatistics channels={channels} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function FilingBatchLookup() {
  const { t } = useTranslation("admin");
  const [id, setId] = useState("");
  const [batch, setBatch] = useState<FilingBatch | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const lookup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const batchId = id.trim();
    if (!/^[a-f0-9]{32}$/i.test(batchId)) {
      setError(t("ai.filingInvalidId"));
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setBatch(null);
    setError("");
    try {
      setBatch(await getAdminFilingBatch(batchId, controller.signal));
    } catch (cause) {
      if (!controller.signal.aborted) setError(lookupError(cause));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return (
    <div className="space-y-4" aria-busy={busy}>
      <form className="space-y-1.5" onSubmit={(event) => void lookup(event)}>
        <label className="font-medium" htmlFor="filing-diagnostic-batch-id">
          {t("ai.filingBatchId")}
        </label>
        <div className="flex gap-2">
          <Input
            id="filing-diagnostic-batch-id"
            aria-describedby="filing-diagnostic-batch-help"
            placeholder={t("ai.filingPasteId")}
            autoComplete="off"
            spellCheck={false}
            readOnly={busy}
            value={id}
            onChange={(event) => {
              setId(event.target.value);
              setError("");
              setBatch(null);
            }}
          />
          <Button type="submit" className="shrink-0" disabled={busy || !id.trim()}>
            {busy ? t("ai.filingQuerying") : t("ai.filingQuery")}
          </Button>
        </div>
        <p id="filing-diagnostic-batch-help" className="text-muted-foreground text-xs">
          {t("ai.filingHelp")}
        </p>
      </form>
      {error && <Notice tone="danger">{error}</Notice>}
      {batch && (
        <section
          aria-label={t("ai.filingBatchResult")}
          className="border-border space-y-2 border-t pt-3"
        >
          <p role="status" className="text-muted-foreground text-xs">
            {t("ai.filingImageCount", { count: batch.items.length })}
          </p>
          <FilingResultRows key={batch.id} batch={batch} />
        </section>
      )}
    </div>
  );
}

function lookupError(cause: unknown) {
  if (cause instanceof ApiError) {
    if (cause.status === 404) return "未找到备案批次，请核对用户提供的编号。";
    if (cause.status === 400) return "批次编号无效，请从备案记录中重新复制。";
    if (cause.status === 403) return "当前账号没有权限查询备案批次。";
  }
  return "查询失败，请重试。";
}

function FilingChannelStatistics({ channels }: { channels: FilingChannel[] }) {
  const { t } = useTranslation("admin");
  const [stats, setStats] = useState<FilingChannelStats[] | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void getFilingChannelStats(controller.signal).then(
      (rows) => {
        if (!controller.signal.aborted) setStats(rows);
      },
      () => {
        if (!controller.signal.aborted) setStats("error");
      },
    );
    return () => controller.abort();
  }, [attempt]);

  if (stats === null) return <p role="status">{t("ai.loadingChannelStats")}</p>;
  if (stats === "error") {
    return (
      <Notice
        tone="danger"
        action={
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              setStats(null);
              setAttempt((previous) => previous + 1);
            }}
          >
            重试
          </Button>
        }
      >
        {t("ai.channelStatsFailed")}
      </Notice>
    );
  }
  if (stats.length === 0) return <p className="text-muted-foreground">{t("ai.noFilingRecords")}</p>;

  const names = new Map(channels.map(({ key, name }) => [key, name]));
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground text-xs">
        成功率按当前在库的可用和失败图片计算。任务耗时包含排队、重试和暂停。
      </p>
      <ul aria-label="各渠道备案统计" className="space-y-3">
        {stats.map((row) => (
          <li key={row.channel}>
            <FilingChannelMetrics row={row} title={names.get(row.channel)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FilingChannelMetrics({ row, title }: { row: FilingChannelStats; title?: string }) {
  const finished = row.active + row.failed;
  return (
    <section className="border-border space-y-2 rounded-xl border p-3 break-words">
      <h3 className="font-medium">{title || row.channel}</h3>
      {title && title !== row.channel && (
        <p className="text-muted-foreground font-mono text-xs">{row.channel}</p>
      )}
      <p className="text-muted-foreground text-xs tabular-nums">
        {row.active} 可用 · {row.pending} 进行中 · {row.failed} 失败
      </p>
      <dl className="border-border grid gap-2 border-t pt-2 sm:grid-cols-3">
        <FilingMetric label="已结束成功率">
          {finished > 0 ? `${Math.round((100 * row.active) / finished)}%` : "暂无已结束图片"}
        </FilingMetric>
        <FilingMetric label="平均任务耗时">
          {row.completed_tasks > 0
            ? `${formatFilingDuration(row.avg_task_ms)} · ${row.completed_tasks} 张`
            : "暂无样本"}
        </FilingMetric>
        <FilingMetric label="近 7 天方舟平均响应">
          {row.provider_calls > 0
            ? `${formatFilingDuration(row.avg_provider_ms)} · ${row.provider_calls} 次`
            : "暂无样本"}
        </FilingMetric>
      </dl>
      {row.failure_reasons?.length > 0 && (
        <details className="border-border border-t pt-2 text-xs">
          <summary className="cursor-pointer">失败原因（{row.failure_reasons.length} 类）</summary>
          <ul className="text-muted-foreground mt-2 flex flex-wrap gap-x-3 gap-y-1">
            {row.failure_reasons.map(({ code, count }) => (
              <li key={code} className="break-all">
                {code} · {count} 张
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function FilingMetric({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  );
}
