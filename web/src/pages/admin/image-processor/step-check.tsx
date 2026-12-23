import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";

import type { CheckItemStatus, ProcessorView } from "@/api/admin/image-processor/type.d";
import { Notice } from "@/components/admin-ui/notice";
import {
  StepList,
  StepListDetail,
  StepListIcon,
  StepListItem,
  StepListName,
  type StepStatus,
} from "@/components/admin-ui/step-list";
import { checkIsStale, trialLine, type TrialLine } from "@/utils/admin/image-processor";

const ITEM_STATUS: Record<CheckItemStatus, StepStatus> = {
  ok: "ok",
  warn: "warn",
  fail: "failed",
};

const TRIAL_TONE_CLASS: Record<TrialLine["tone"], string> = {
  ok: "",
  warn: "text-status-warning",
  fail: "text-destructive",
  none: "text-muted-foreground",
};

/** 试跑摘要里的一行值：成功用等宽数字，其余按状态着色并显示后端给的原因 */
function TrialValue({ line }: { line: TrialLine }) {
  return (
    <dd
      className={`tabular-nums ${line.tone === "ok" ? "font-mono" : TRIAL_TONE_CLASS[line.tone]}`}
    >
      {line.text}
    </dd>
  );
}

/**
 * 第四步：校验与试跑结果。逐项展示 checks（ok / warn / fail）与试跑体积耗时；
 * 校验过期（保存后 version 超过校验针对的 version）时不展示旧结论，提示重新校验。
 * @param processor 已保存的处理服务；还没保存时为 null
 * @param running 正在校验
 */
export function StepCheck({
  processor,
  running,
}: {
  processor: ProcessorView | null;
  running: boolean;
}) {
  const { t } = useTranslation("admin");
  if (running) {
    return (
      <div className="text-muted-foreground flex items-center gap-2 py-6 text-sm" aria-busy="true">
        <Loader2 className="size-4 animate-spin" />
        {t("imageProcessor.checking")}
      </div>
    );
  }
  const check = processor?.check;
  if (!processor || !check) {
    return <Notice tone="neutral">{t("imageProcessor.unchecked")}</Notice>;
  }
  const stale = checkIsStale(processor);
  const imageLine = trialLine(check, "image");
  const videoLine = trialLine(check, "video");
  const hasWarn = check.checks.some((item) => item.status === "warn");

  return (
    <div className="flex flex-col gap-4">
      {stale && (
        <Notice tone="warning" title={t("imageProcessor.configChanged")}>
          {t("imageProcessor.oldResults", { version: check.version })}
        </Notice>
      )}

      <StepList>
        {check.checks.map((item) => (
          <StepListItem key={item.key} status={ITEM_STATUS[item.status]}>
            <StepListIcon status={ITEM_STATUS[item.status]} />
            <StepListName>{item.label}</StepListName>
            {item.message && (
              <StepListDetail className="text-muted-foreground text-xs">
                {item.message}
              </StepListDetail>
            )}
          </StepListItem>
        ))}
      </StepList>

      <dl className="bg-muted/40 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg border px-3 py-2 text-sm">
        <dt className="text-muted-foreground">{t("imageProcessor.imageTrial")}</dt>
        <TrialValue line={imageLine} />
        <dt className="text-muted-foreground">{t("imageProcessor.posterTrial")}</dt>
        <TrialValue line={videoLine} />
      </dl>

      {!stale &&
        (check.ok ? (
          <Notice
            tone={hasWarn ? "warning" : "success"}
            title={hasWarn ? t("imageProcessor.publishWarning") : t("imageProcessor.publishPass")}
          />
        ) : (
          <Notice tone="danger" title={t("imageProcessor.publishFail")} />
        ))}
    </div>
  );
}
