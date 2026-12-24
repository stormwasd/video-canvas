import { describe, expect, test } from "bun:test";

import type { Segment } from "@/api/drama/type";
import {
  resolveSegmentTaskOutcome,
  runSequentialTailBatch,
  type SequentialBatchProgress,
} from "@/utils/drama/tail-batch";

const mkSeg = (id: string, seq: number) => ({ id, seq });

describe("drama sequential tail-frame batch (顺序串行自动接尾帧)", () => {
  test("严格串行：第 N 段必须等第 N-1 段完成后才提交", async () => {
    const events: string[] = [];
    const progress: SequentialBatchProgress[] = [];
    const ac = new AbortController();

    const res = await runSequentialTailBatch({
      items: [mkSeg("s1", 0), mkSeg("s2", 1), mkSeg("s3", 2)],
      signal: ac.signal,
      onProgress: (p) => progress.push(p),
      submitOne: async (item) => {
        events.push(`submit:${item.id}`);
        return { ok: true, taskIds: [`t_${item.id}`] };
      },
      waitForTask: async (item) => {
        events.push(`done:${item.id}`);
        return "succeeded";
      },
    });

    expect(res).toEqual({ succeeded: 3, failed: 0, canceled: false });
    expect(events).toEqual([
      "submit:s1",
      "done:s1",
      "submit:s2",
      "done:s2",
      "submit:s3",
      "done:s3",
    ]);
    expect(progress[0]).toEqual({ current: 1, total: 3, segmentNo: 1, phase: "submitting" });
    expect(progress[1]).toEqual({ current: 1, total: 3, segmentNo: 1, phase: "waiting" });
  });

  test("中途取消后立即停止，不再提交后续片段", async () => {
    const events: string[] = [];
    const ac = new AbortController();

    const res = await runSequentialTailBatch({
      items: [mkSeg("s1", 0), mkSeg("s2", 1), mkSeg("s3", 2)],
      signal: ac.signal,
      onProgress: () => {},
      submitOne: async (item) => {
        events.push(`submit:${item.id}`);
        return { ok: true, taskIds: [`t_${item.id}`] };
      },
      waitForTask: async (item) => {
        events.push(`done:${item.id}`);
        if (item.id === "s1") ac.abort();
        return "succeeded";
      },
    });

    expect(res.canceled).toBe(true);
    expect(events).toEqual(["submit:s1", "done:s1"]);
  });

  test("单段失败不中断整轮，统计失败数并继续下一段", async () => {
    const ac = new AbortController();
    const res = await runSequentialTailBatch({
      items: [mkSeg("s1", 0), mkSeg("s2", 1), mkSeg("s3", 2)],
      signal: ac.signal,
      onProgress: () => {},
      submitOne: async (item) =>
        item.id === "s1" ? { ok: false } : { ok: true, taskIds: [`t_${item.id}`] },
      waitForTask: async (item) => (item.id === "s2" ? "failed" : "succeeded"),
    });

    expect(res).toEqual({ succeeded: 1, failed: 2, canceled: false });
  });

  test("提交前若同场景上一段正在重生成，先触发 waitForPrev 等上一段出片后再提交本段", async () => {
    const events: string[] = [];
    const progress: SequentialBatchProgress[] = [];
    const ac = new AbortController();

    const res = await runSequentialTailBatch({
      items: [mkSeg("s6", 5), mkSeg("s7", 6)],
      signal: ac.signal,
      onProgress: (p) => progress.push(p),
      waitForPrev: async (item, _signal, onWaitingPrev) => {
        if (item.id === "s6") {
          onWaitingPrev(5);
          events.push("wait_prev:5");
        }
        return "ready";
      },
      submitOne: async (item) => {
        events.push(`submit:${item.id}`);
        return { ok: true, taskIds: [`t_${item.id}`] };
      },
      waitForTask: async (item) => {
        events.push(`done:${item.id}`);
        return "succeeded";
      },
    });

    expect(res).toEqual({ succeeded: 2, failed: 0, canceled: false });
    expect(events).toEqual(["wait_prev:5", "submit:s6", "done:s6", "submit:s7", "done:s7"]);
    expect(progress[0]).toEqual({
      current: 1,
      total: 2,
      segmentNo: 6,
      phase: "waiting_prev",
      waitingPrevNo: 5,
    });
  });

  test("运行中动态向队列末尾追加下一段时，自动接续执行并更新 total", async () => {
    const queue = [mkSeg("s6", 5)];
    const events: string[] = [];
    const totals: number[] = [];
    const ac = new AbortController();

    const res = await runSequentialTailBatch({
      items: queue,
      signal: ac.signal,
      onProgress: (p) => totals.push(p.total),
      submitOne: async (item) => {
        events.push(`submit:${item.id}`);
        if (item.id === "s6") queue.push(mkSeg("s7", 6));
        return { ok: true, taskIds: [`t_${item.id}`] };
      },
      waitForTask: async (item) => {
        events.push(`done:${item.id}`);
        return "succeeded";
      },
    });

    expect(res).toEqual({ succeeded: 2, failed: 0, canceled: false });
    expect(events).toEqual(["submit:s6", "done:s6", "submit:s7", "done:s7"]);
    expect(totals[totals.length - 1]).toBe(2);
  });

  test("resolveSegmentTaskOutcome 同时兼容数字 id 和 hex task_ref 且要求视频素材就绪", () => {
    const seg = {
      id: "s1",
      takes: [
        {
          taskId: "hex_abc",
          status: "succeeded",
          asset: { id: "901", url: "/files/v1.mp4" },
        },
        {
          taskId: "42",
          status: "failed",
        },
      ],
    } as unknown as Segment;

    expect(resolveSegmentTaskOutcome(seg, ["100", "hex_abc"])).toBe("succeeded");
    expect(resolveSegmentTaskOutcome(seg, ["42"])).toBe("failed");
    expect(resolveSegmentTaskOutcome(seg, ["999"])).toBeNull();
  });
});
