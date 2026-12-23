import { useSharedWorkspace } from "@/hooks/use-shared-workspace";
import { motion } from "motion/react";
import { CircleX, Loader2, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import { StatusPill } from "@/components/drama/status-pill";
import { Button } from "@/components/ui/button";
import { DURATION, EASE_OUT } from "@/lib/motion";
import { hasVideo, latestError } from "@/utils/drama/segments";

import { PromptPane } from "./prompt-pane";
import { RefsBar } from "./refs-bar";
import { useStudio } from "./use-studio";

/** 右侧检查器：撑满所在分栏（宽度由用户拖动），自己滚动 */
const INSPECTOR = "bg-card h-full w-full min-w-0 overflow-y-auto";

/** 编辑区标题「第 N 集 · 第 M 段」：M 是当前选中的片段序号（和底部片段条格子上的序号一致），随选中片段变 */
export function EditorHeading({ no, seq }: { no: number; seq: number }) {
  const { t } = useTranslation("presets");
  return (
    <h2 className="font-display min-w-0 truncate text-[17px] font-bold tracking-wide">
      {t("studio.heading", { no, segment: seq + 1 })}
    </h2>
  );
}

/** 右侧编辑区：标题（第几集第几段）、参考素材条、提示词、失败提示（时长、视频模型和生成按钮在顶栏） */
export function Editor() {
  const { t } = useTranslation("presets");
  const shared = useSharedWorkspace();
  const { selected, actions, segmentsStatus, no } = useStudio();

  if (!selected) {
    return (
      <section className={INSPECTOR}>
        <p className="text-muted-foreground mt-20 px-6 text-center text-sm">
          {segmentsStatus === "loading"
            ? t("studio.loading")
            : segmentsStatus === "error"
              ? t("studio.loadFailed")
              : t("studio.noSegments")}
        </p>
      </section>
    );
  }

  const error = latestError(selected);
  const out = hasVideo(selected);

  return (
    <section
      aria-label={t("studio.segmentLabel", { no, segment: selected.seq + 1 })}
      className={INSPECTOR}
    >
      <motion.div
        key={selected.id}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: DURATION.base, ease: EASE_OUT }}
        className="flex h-full flex-col gap-4 px-4 pt-4 pb-4"
      >
        <div className="flex items-baseline gap-2">
          <EditorHeading no={no} seq={selected.seq} />
          <span className="flex-1" />
          {selected.status === "error" && (
            <StatusPill tone="destructive">{t("studio.failed")}</StatusPill>
          )}
          {selected.status === "running" && (
            <StatusPill tone="running">
              <Loader2 className="animate-spin" />
              {t("studio.running")}
            </StatusPill>
          )}
          {selected.status !== "running" && selected.status !== "error" && out && (
            <StatusPill tone="success">{t("studio.done")}</StatusPill>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            hidden={!!shared}
            disabled={!!shared}
            aria-label={t("studio.deleteSegment")}
            title={t("studio.deleteSegment")}
            onClick={() => void actions.remove(selected)}
          >
            <Trash2 />
          </Button>
        </div>

        <RefsBar />

        {shared ? (
          <div className="whitespace-pre-wrap text-sm">
            <p>{selected.prompt}</p>
            {Object.entries(selected.adaptations ?? {}).map(([key, item]) => (
              <details key={key}>
                <summary>{key}</summary>
                {item.prompt}
              </details>
            ))}
          </div>
        ) : (
          <PromptPane key={selected.id} segment={selected} />
        )}

        {error && (
          <div
            role="alert"
            className="bg-destructive/8 border-destructive/25 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm"
          >
            <CircleX className="text-destructive mt-0.5 size-4 shrink-0" />
            <div>{error}</div>
          </div>
        )}
      </motion.div>
    </section>
  );
}
