import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";

import { VideoModelMenu } from "@/components/drama/video-model-menu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatLabel } from "@/utils/drama/adaptation";
import { hasVideo } from "@/utils/drama/segments";

import { useStudio } from "./use-studio";

/** 为什么现在不能生成；能生成为 null（写进按钮的悬停提示） */
function useBlockedReason(): string | null {
  const { t } = useTranslation("presets");
  const { selected, plan, video, submitting, format, promptView, adaptStateOf } = useStudio();
  if (!selected || !plan) return t("studio.noSelectedSegment");
  if (selected.status === "running") return t("studio.segmentGenerating");
  if (submitting.has(selected.id)) return t("studio.submitting");
  if (video.status === "idle" || video.status === "loading") return t("studio.modelListLoading");
  if (!video.model) return t("studio.noReferenceVideoModel");
  // 选的是「原稿」就不要求转写：原稿直接生成；选的是「转写」才看转写稿好了没有
  if (promptView === "adapted") {
    const adapt = adaptStateOf(selected);
    if (adapt === "busy") return t("studio.adapting");
    if (adapt === "none" && format !== "seedance")
      return t("studio.adaptFirst", { format: formatLabel(format) });
  }
  return Object.values(plan.errors)[0] ?? null;
}

/**
 * 片场顶栏右侧的生成操作：视频模型选择 + 「立即生成 · 积分」。
 * 生成的是当前选中的片段；积分不够时数字标红，原因写在悬停提示里。
 */
export function GenerateControls() {
  const { t } = useTranslation("presets");
  const { selected, credits, availableCredits, actions, submitting, video } = useStudio();
  const blocked = useBlockedReason();
  const busy = !!selected && (submitting.has(selected.id) || selected.status === "running");
  const out = !!selected && hasVideo(selected);
  const lowCredits =
    credits !== undefined && availableCredits !== null && credits > availableCredits;

  return (
    <div className="flex items-center gap-1.5">
      <VideoModelMenu
        models={video.models}
        loading={video.status === "idle" || video.status === "loading"}
        model={video.model}
        onPick={video.setModel}
      />
      <Button
        size="sm"
        disabled={!!blocked}
        title={
          blocked ??
          (lowCredits
            ? t("studio.creditsInsufficient", { credits, available: availableCredits })
            : t("studio.generateHint"))
        }
        onClick={() => selected && void actions.generate(selected)}
      >
        {busy && <Loader2 className="animate-spin" />}
        {out ? t("studio.generateAgain") : t("studio.generateNow")}
        {credits !== undefined && (
          <>
            <span aria-hidden className="opacity-50">
              ·
            </span>
            <span className={cn("tabular-nums", lowCredits && "text-destructive")}>{credits}</span>
          </>
        )}
      </Button>
    </div>
  );
}
