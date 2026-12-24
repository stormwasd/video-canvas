import { describe, expect, test } from "bun:test";

import type { Segment } from "@/api/drama/type";
import type { RefAsset } from "@/utils/drama/segment-assets";
import {
  findTailFrameCandidate,
  h3TailFrameLines,
  isSameScene,
  runningSameScenePrev,
  tailFramePromptLine,
} from "@/utils/drama/tail-frame";

const sceneAssets: RefAsset[] = [
  { id: "sc_hall", label: "灵堂", kind: "image", type: "scene", assetId: "203", src: "/files/203.png" },
  { id: "sc_side", label: "灵堂侧厅", kind: "image", type: "scene", assetId: "201", src: "/files/201.png" },
];

const mkSeg = (id: string, seq: number, prompt: string, withVideo = false): Segment => ({
  id,
  seq,
  seconds: 6,
  prompt,
  revision: 1,
  status: "idle",
  chosenTaskId: withVideo ? `t_${id}` : null,
  takes: withVideo
    ? [
        {
          taskId: `t_${id}`,
          status: "succeeded",
          progress: 100,
          createdAt: "2026-12-19T00:00:00Z",
          asset: { id: "900", url: `/files/${id}.mp4`, durationMs: 6000 },
        } as unknown as Segment["takes"][number],
      ]
    : [],
  adaptations: {},
});

describe("drama tail-frame continuity (同场景自动尾帧接续)", () => {
  test("isSameScene 同场景返回 true，跨场景返回 false", () => {
    expect(isSameScene("在 @[灵堂](sc_hall) 内", "继续在 @[灵堂](sc_hall) 对峙", sceneAssets)).toBe(true);
    expect(isSameScene("在 @[灵堂](sc_hall) 内", "切到 @[灵堂侧厅](sc_side) 验遗嘱", sceneAssets)).toBe(false);
    expect(isSameScene("无场景引用", "在 @[灵堂](sc_hall) 内", sceneAssets)).toBe(true);
  });

  test("findTailFrameCandidate 对同场景已出片的上一段返回 ready，跨场景返回 cross_scene", () => {
    const segs = [
      mkSeg("s1", 0, "在 @[灵堂](sc_hall) 冲突", true),
      mkSeg("s2", 1, "在 @[灵堂](sc_hall) 续接", true),
      mkSeg("s3", 2, "切到 @[灵堂侧厅](sc_side) 看纸背", false),
    ];
    expect(findTailFrameCandidate(segs, "s1", sceneAssets).state).toBe("none");
    const c2 = findTailFrameCandidate(segs, "s2", sceneAssets);
    expect(c2.state).toBe("ready");
    if (c2.state === "ready") {
      expect(c2.prevNo).toBe(1);
      expect(c2.prevRunning).toBe(false);
      expect(c2.videoUrl).toBe("/files/s1.mp4");
    }
    const c3 = findTailFrameCandidate(segs, "s3", sceneAssets);
    expect(c3).toEqual({ state: "cross_scene", prevNo: 2 });
  });

  test("上一段正在重生成新版或首次生成中时，准确识别 prevRunning / waiting_prev 与 runningSameScenePrev", () => {
    const seg1Regen: Segment = {
      ...mkSeg("s1", 0, "在 @[灵堂](sc_hall) 冲突", true),
      status: "running",
      takes: [
        ...mkSeg("s1", 0, "在 @[灵堂](sc_hall) 冲突", true).takes,
        { taskId: "t_s1_v2", status: "running", progress: 30, createdAt: "2026-12-20T00:00:00Z" } as unknown as Segment["takes"][number],
      ],
    };
    const seg2 = mkSeg("s2", 1, "在 @[灵堂](sc_hall) 续接", false);
    const candRegen = findTailFrameCandidate([seg1Regen, seg2], "s2", sceneAssets);
    expect(candRegen.state).toBe("ready");
    if (candRegen.state === "ready") {
      expect(candRegen.prevRunning).toBe(true);
    }
    const busyRegen = runningSameScenePrev([seg1Regen, seg2], "s2", sceneAssets);
    expect(busyRegen).toEqual({
      prevSegmentId: "s1",
      prevNo: 1,
      hasExistingVideo: true,
      activeTaskIds: ["t_s1_v2"],
      queuedInClient: false,
    });

    // 上一段虽尚未提交到后端，但已在前端截帧提交中或串行等待队列中时，findTailFrameCandidate 与 runningSameScenePrev 均立即识别为忙碌
    const seg1Idle = mkSeg("s1", 0, "在 @[灵堂](sc_hall) 冲突", true);
    const busySet = new Set(["s1"]);
    const candClientBusy = findTailFrameCandidate([seg1Idle, seg2], "s2", sceneAssets, undefined, busySet);
    expect(candClientBusy.state).toBe("ready");
    if (candClientBusy.state === "ready") {
      expect(candClientBusy.prevRunning).toBe(true);
    }
    const busyQueued = runningSameScenePrev([seg1Idle, seg2], "s2", sceneAssets, undefined, busySet);
    expect(busyQueued?.queuedInClient).toBe(true);

    const seg1First: Segment = {
      ...mkSeg("s1", 0, "在 @[灵堂](sc_hall) 冲突", false),
      status: "running",
      takes: [{ taskId: "t_s1_v1", status: "running", progress: 10, createdAt: "2026-12-20T00:00:00Z" } as unknown as Segment["takes"][number]],
    };
    expect(findTailFrameCandidate([seg1First, seg2], "s2", sceneAssets)).toEqual({
      state: "waiting_prev",
      prevSegmentId: "s1",
      prevNo: 1,
    });
    expect(runningSameScenePrev([seg1First, seg2], "s2", sceneAssets)?.hasExistingVideo).toBe(false);

    // 跨场景不等待上一段
    const segCross = mkSeg("s3", 1, "切到 @[灵堂侧厅](sc_side) 验遗嘱", false);
    expect(runningSameScenePrev([seg1Regen, segCross], "s3", sceneAssets)).toBeNull();
  });

  test("h3TailFrameLines 与 tailFramePromptLine 生成规范锚点提示词（含姿态优先于故事板规则）", () => {
    const h3 = h3TailFrameLines(2, 1);
    expect(h3.definition).toContain("<Picture 2>");
    expect(h3.definition).toContain("#1");
    expect(h3.definition).toContain("AUTHORITATIVE");
    expect(h3.retention).toContain("partially_preserved");
    expect(h3.retention).toContain("never snap them onto a chair");
    expect(tailFramePromptLine(2, 1, "zh")).toContain("图片2为上一段（第1段）视频的真实结尾帧");
    expect(tailFramePromptLine(2, 1, "en")).toContain("<Picture 2>");
  });
});

import { planSegmentInput } from "@/utils/drama/segment-input";
import type { TaskCapabilities } from "@/utils/tasks/capabilities";

const h3Caps: TaskCapabilities = {
  ops: ["omni"],
  prompt_format: "h3",
  prompt: { max_length: 0 },
  refs: {
    image: { on: true, max: 3 },
    audio: { on: true, max: 3 },
  },
  params: {
    duration: { open: true, values: [6, 9], default: 6 },
    ratio: { open: true, values: ["9:16"], default: "9:16" },
  },
};

describe("planSegmentInput tail-frame integration", () => {
  const h3Prompt = [
    "subject_definitions:",
    "<Subject 1> is @[灵堂](sc_hall) room.",
    "",
    "retention_analysis:",
    "<Subject 1>: fully_preserved",
    "",
    "detailed_description:",
    "[Shot 1] Wide shot in <Subject 1>.",
  ].join("\n");

  test("图位充足时自动把尾帧排在故事板后并写入 H3 定义段与保留段", () => {
    const plan = planSegmentInput({
      caps: h3Caps,
      prompt: h3Prompt,
      seconds: 6,
      ratio: "9:16",
      overrides: {},
      assets: sceneAssets,
      board: { assetId: "100", shotCount: 4, stale: false, src: "/files/100.png" },
      tailFrame: { assetId: "101", url: "/files/101.png", fromNo: 1, sourceKey: "t1:/files/s1.mp4" },
    });
    expect(Object.keys(plan.errors)).toEqual([]);
    expect(plan.input.images).toEqual([100, 101, 203]);
    expect(String(plan.input.prompt)).toContain("<Picture 2> is the real rendered ending frame from the immediately preceding segment (#1)");
    expect(String(plan.input.prompt)).toContain("<Picture 2> (ending frame of segment #1): partially_preserved");
  });

  test("参考图已达模型上限时优雅跳过尾帧并给提示，不阻断提交", () => {
    const tightCaps: TaskCapabilities = {
      ...h3Caps,
      refs: { image: { on: true, max: 2 }, audio: { on: true, max: 3 } },
    };
    const plan = planSegmentInput({
      caps: tightCaps,
      prompt: h3Prompt,
      seconds: 6,
      ratio: "9:16",
      overrides: {},
      assets: sceneAssets,
      board: { assetId: "100", shotCount: 4, stale: false, src: "/files/100.png" },
      tailFrame: { assetId: "101", url: "/files/101.png", fromNo: 1, sourceKey: "t1:/files/s1.mp4" },
    });
    expect(Object.keys(plan.errors)).toEqual([]);
    expect(plan.input.images).toEqual([100, 203]);
    expect(plan.notices.some((n) => n.includes("自动跳过第 1 段尾帧"))).toBe(true);
  });
});
