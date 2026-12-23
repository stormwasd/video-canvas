import i18n from "i18next";

import { formatElapsed, type PendingPhase } from "@/utils/tasks/node-view";

/** 产物种类，决定「即将完成」时说正在保存什么 */
type MediaKind = "image" | "video" | "audio";

/**
 * 还没结束的任务在占位上显示的文案，画布节点和首页结果格子共用，改文案只改这里。
 * @param phase 展示阶段（见 derivePendingPhase）
 * @param mediaType 产物种类
 * @returns 标题、说明（可能没有）和进度（未知为 null）
 */
export function pendingCopy(
  phase: PendingPhase,
  mediaType: MediaKind,
): { title: string; detail: string; progress: number | null } {
  switch (phase.phase) {
    case "queued":
      return {
        title: i18n.t("generation:pending.queued"),
        detail: i18n.t("generation:pending.queuedDetail"),
        progress: null,
      };
    case "running":
      return {
        title: i18n.t("generation:pending.running"),
        detail:
          phase.elapsedMs === null
            ? i18n.t("generation:pending.syncing")
            : i18n.t("generation:pending.elapsed", { duration: formatElapsed(phase.elapsedMs) }),
        progress: phase.progress,
      };
    case "finalizing":
      return {
        title: i18n.t("generation:pending.finalizing"),
        detail: i18n.t(`generation:pending.saving.${mediaType}`),
        progress: null,
      };
  }
}
