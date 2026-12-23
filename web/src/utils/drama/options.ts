import type { DramaPhase, DramaRatio, DramaStatus } from "@/api/drama/type";
import i18n from "i18next";

/** 成片比例（宽、高用来画小方块示意） */
export const RATIOS: { key: Exclude<DramaRatio, "">; w: number; h: number }[] = [
  { key: "9:16", w: 9, h: 16 },
  { key: "16:9", w: 16, h: 9 },
  { key: "21:9", w: 21, h: 9 },
  { key: "3:4", w: 3, h: 4 },
  { key: "4:3", w: 4, h: 3 },
  { key: "1:1", w: 1, h: 1 },
];

/** 单集时长档位（秒） */
export const EPISODE_SECOND_OPTIONS = [60, 90, 120, 180] as const;

export const MIN_EPISODE_SECONDS = 30;
export const MAX_EPISODE_SECONDS = 180;

export const DEFAULT_EPISODE_SECONDS = 60;

/** 自定义画风的 style_key */
export const CUSTOM_STYLE_KEY = "custom";

/** 新建时默认选中的画风；清单里没有就取第一个 */
export const DEFAULT_STYLE_KEY = "real_city_film";

/** 原文字数上限：500 万字（接口契约 §1，与后端同口径） */
export const SOURCE_MAX_CHARS = 5_000_000;

/** 上传支持的扩展名 */
export const SOURCE_EXTENSIONS = ["txt", "md", "docx"] as const;

/** 文件名的扩展名，小写，没有返回空串 */
export const extOf = (name: string): string => {
  const i = name.lastIndexOf(".");
  return i < 0 ? "" : name.slice(i + 1).toLowerCase();
};

/**
 * 上传文件的本地预检：只拦显然不对的格式（给 PDF 一句明确的话），
 * 内容为空、超长等以后端 67002 / 67003 为准。通过返回 null。
 */
export function checkSourceFile(file: Pick<File, "name">): string | null {
  const ext = extOf(file.name);
  if (ext === "pdf") return i18n.t("presets:start.pdfUnsupported");
  if (!(SOURCE_EXTENSIONS as readonly string[]).includes(ext)) {
    return i18n.t("presets:start.fileTypesOnly");
  }
  return null;
}

/** 粘贴文本的本地预检：空白 / 超长 */
export function checkSourceText(text: string): string | null {
  if (text.trim().length === 0) return i18n.t("presets:start.textEmpty");
  if (text.length > SOURCE_MAX_CHARS) return i18n.t("presets:start.textTooLong");
  return null;
}

/** 短剧状态的展示文案与是否进行中 */
export function dramaStatusLabel(
  status: DramaStatus,
  phase: DramaPhase = "done",
): { text: string; busy: boolean } {
  // 自动规划优先：第一批规划完 status 已是 outlined，但规划还没结束
  if (phase === "running") return { text: i18n.t("presets:start.planning"), busy: true };
  if (phase === "paused") return { text: i18n.t("presets:start.planningPaused"), busy: false };
  switch (status) {
    case "analyzing":
      return { text: i18n.t("presets:start.analyzing"), busy: true };
    case "outlined":
      return { text: i18n.t("presets:start.outlined"), busy: false };
    case "scripting":
      return { text: i18n.t("presets:start.scripting"), busy: true };
    case "ready":
      return { text: i18n.t("presets:start.ready"), busy: false };
    case "failed":
      return { text: i18n.t("presets:start.failed"), busy: false };
  }
}

/** 列表卡下的三步进度点（剧本 · 资产 · 视频）：0 未开始 / 0.5 进行中 / 1 完成 */
export function dramaProgress(summary: {
  status: DramaStatus;
  episodeCount: number;
  lockedCount: number;
}): [number, number, number] {
  const script = summary.status === "ready" ? 1 : summary.episodeCount > 0 ? 0.5 : 0;
  const assets =
    summary.lockedCount <= 0
      ? 0
      : summary.episodeCount > 0 && summary.lockedCount >= summary.episodeCount
        ? 1
        : 0.5;
  return [script, assets, 0];
}
