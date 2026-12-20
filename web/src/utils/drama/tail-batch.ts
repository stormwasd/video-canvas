import type { Segment } from "@/api/drama/type";

/** 顺序接尾帧批量生成的实时进度 */
export type SequentialBatchProgress = {
  current: number;
  total: number;
  segmentNo: number;
  phase: "waiting_prev" | "submitting" | "waiting";
  waitingPrevNo?: number;
};

/** 单段等待结果 */
export type TaskOutcome = "succeeded" | "failed" | "canceled";

/** 整轮顺序批量生成的统计 */
export type SequentialBatchResult = {
  succeeded: number;
  failed: number;
  canceled: boolean;
};

/**
 * 从最新的片段快照里读取本次提交的任务是否已经到达终态。
 * 同时匹配数字 id 和十六进制 task_ref，兼容前后端两种任务编号表示。
 */
export function resolveSegmentTaskOutcome(
  segment: Segment | undefined,
  taskIds: readonly string[],
): TaskOutcome | null {
  if (!segment || taskIds.length === 0) return null;
  const idSet = new Set(taskIds.filter(Boolean));
  const take = segment.takes.find((item) => idSet.has(String(item.taskId)));
  if (!take) return null;
  if (take.status === "succeeded" && take.asset?.url) return "succeeded";
  if (take.status === "failed") return "failed";
  if (take.status === "canceled") return "canceled";
  return null;
}

/**
 * 按片段顺序逐个提交视频并等待当前段完成再进入下一段，确保每一段同场景都能抽取上一段真实尾帧
 * 作为空间、服装与姿态锚点，避免一次性并发入队导致后续段落吃不到前一段尾帧。
 */
export async function runSequentialTailBatch<T extends { id: string; seq: number }>(args: {
  items: readonly T[];
  signal: AbortSignal;
  onProgress: (progress: SequentialBatchProgress) => void;
  /** 可选：提交本段前若同场景上一段正在生成（例如重生成新版中），先等它出片再抽最新尾帧 */
  waitForPrev?: (
    item: T,
    signal: AbortSignal,
    onWaitingPrev: (prevNo: number) => void,
  ) => Promise<"ready" | "canceled">;
  submitOne: (item: T) => Promise<{ ok: true; taskIds: string[] } | { ok: false }>;
  waitForTask: (item: T, taskIds: string[], signal: AbortSignal) => Promise<TaskOutcome>;
}): Promise<SequentialBatchResult> {
  let succeeded = 0;
  let failed = 0;

  for (let i = 0; i < args.items.length; i++) {
    if (args.signal.aborted) {
      return { succeeded, failed, canceled: true };
    }
    const item = args.items[i];

    if (args.waitForPrev) {
      const prevRes = await args.waitForPrev(item, args.signal, (prevNo) => {
        args.onProgress({
          current: i + 1,
          total: args.items.length,
          segmentNo: item.seq + 1,
          phase: "waiting_prev",
          waitingPrevNo: prevNo,
        });
      });
      if (args.signal.aborted || prevRes === "canceled") {
        return { succeeded, failed, canceled: true };
      }
    }

    args.onProgress({
      current: i + 1,
      total: args.items.length,
      segmentNo: item.seq + 1,
      phase: "submitting",
    });

    const submitted = await args.submitOne(item);
    if (args.signal.aborted) {
      return { succeeded, failed, canceled: true };
    }
    if (!submitted.ok) {
      failed += 1;
      continue;
    }

    args.onProgress({
      current: i + 1,
      total: args.items.length,
      segmentNo: item.seq + 1,
      phase: "waiting",
    });

    const outcome = await args.waitForTask(item, submitted.taskIds, args.signal);
    if (args.signal.aborted || outcome === "canceled") {
      return { succeeded, failed, canceled: true };
    }
    if (outcome === "succeeded") succeeded += 1;
    else failed += 1;
  }

  return { succeeded, failed, canceled: false };
}
