import axios from "axios";
import i18n from "i18next";

import type { exportCanvas } from "@/api/canvas";
import type { CanvasExportVersion } from "@/api/canvas/type";

import { exportFileName } from "./transfer-file";

/** 导出流程需要的外部能力，由调用方注入，流程本身不依赖 React 和浏览器 */
export type CanvasExportDeps = {
  /** 要导出的画布 ID */
  canvasId: string;
  /** 画布标题，用来生成文件名和提示文案 */
  title: string;
  /** 立即保存，返回保存后是否已经没有未保存的内容 */
  saveNow: () => Promise<boolean>;
  /** 保存成功后读取协作会话的确认版本，个人画布省略 */
  getVersion?: () => CanvasExportVersion;
  /** 向后端请求导出文档；signal 用来中止请求 */
  exportCanvas: typeof exportCanvas;
  /** 取消信号；不传表示不可取消 */
  signal?: AbortSignal;
  /** 把文档存成文件下载到本地 */
  download: (fileName: string, data: unknown) => void;
  /** 给用户的提示 */
  notify: {
    /** 成功提示 */
    success(message: string): void;
    /** 需要留意但不影响结果的提示 */
    warning(message: string): void;
    /** 失败提示 */
    error(message: string): void;
  };
};

/** 一次导出的结果：成功、失败（保存没成功或请求出错）、被用户取消 */
export type ExportOutcome = "done" | "failed" | "cancelled";

/**
 * 导出当前画布为文件：先保存，再请求导出，最后下载。
 * 为什么先保存：后端只导出已保存的内容，不先存的话没保存的改动会悄悄缺失；存不上就不导出。
 * 请求失败时只终止流程，不向外抛错。
 * @param deps 画布信息和注入的外部能力
 */
export async function runCanvasExport(deps: CanvasExportDeps): Promise<ExportOutcome> {
  const { canvasId, title, saveNow, notify, signal } = deps;

  if (!(await saveNow())) {
    notify.error(i18n.t("canvas:exportFlow.unsaved"));
    return "failed";
  }
  // 保存期间用户点了取消：不必再发请求
  if (signal?.aborted) return "cancelled";

  let result: Awaited<ReturnType<typeof exportCanvas>>;
  try {
    result = deps.getVersion
      ? await deps.exportCanvas(canvasId, signal, deps.getVersion())
      : await deps.exportCanvas(canvasId, signal);
  } catch (error) {
    // 主动取消不是失败：请求层不会为它弹提示，由调用方告诉用户「已取消」
    if (axios.isCancel(error)) return "cancelled";
    /**
     * 请求失败时请求层已弹出全局错误提示，这里不再重复提示（见 coding-standards §3），只终止流程。
     */
    return "failed";
  }

  // 取消时响应恰好已经到了：事实上没取消成，按成功处理，文件照常下载
  deps.download(exportFileName(title), result.document);
  notify.success(i18n.t("canvas:exportFlow.exported", { title }));
  if (result.skippedAssets > 0) {
    notify.warning(i18n.t("canvas:exportFlow.skippedAssets", { count: result.skippedAssets }));
  }
  return "done";
}
