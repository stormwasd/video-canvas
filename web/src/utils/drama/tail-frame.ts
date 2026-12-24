import { uploadAsset } from "@/api/asset";
import type { Segment } from "@/api/drama/type";
import { parsePrompt } from "@/utils/canvas/prompt-tokens";
import { grabFrame } from "@/utils/canvas/frame-run";
import { frameEngine, supportsTrim } from "@/utils/canvas/trim-engine";

import type { RefAsset } from "./segment-assets";
import { isRunning, playableTake } from "./segments";

/** 已提取并上传到素材库的上一段尾帧 */
export type TailFrameAsset = {
  assetId: string;
  url: string;
  fromNo: number;
  sourceKey: string;
};

/** 选中片段相对上一段视频的尾帧接续状态 */
export type TailFrameCandidate =
  | {
      state: "ready";
      prevSegmentId: string;
      prevNo: number;
      /** 上一段在已有旧版本的同时，是否正在重生成新版本 */
      prevRunning: boolean;
      sourceKey: string;
      videoUrl: string;
      cached: TailFrameAsset | null;
    }
  | {
      /** 上一段还没有已采用视频，但正在生成中；同场景可等待出片后自动接尾帧 */
      state: "waiting_prev";
      prevSegmentId: string;
      prevNo: number;
    }
  | { state: "cross_scene"; prevNo: number }
  | { state: "none" };

/** 内存缓存：同一个上一段采用视频只截帧上传一次，反复重生成秒复用 */
const tailFrameCache = new Map<string, TailFrameAsset>();

export const getCachedTailFrame = (sourceKey: string): TailFrameAsset | null =>
  tailFrameCache.get(sourceKey) ?? null;

export const setCachedTailFrame = (asset: TailFrameAsset): void => {
  tailFrameCache.set(asset.sourceKey, asset);
};

/** 提取一段提示词里引用到的所有「场景」资产 id */
export function citedSceneIds(prompt: string, assets: readonly RefAsset[]): Set<string> {
  const byId = new Map(assets.map((a) => [a.id, a]));
  const scenes = new Set<string>();
  for (const seg of parsePrompt(prompt)) {
    if (seg.type !== "ref") continue;
    const asset = byId.get(seg.id);
    if (asset?.type === "scene") scenes.add(asset.id);
  }
  return scenes;
}

/**
 * 判断两段是否处于同一场景：
 * - 两段都引用了场景资产，且至少共享 1 个相同场景 id → 同场景（true）
 * - 两段都引用了场景资产，但没有任何交集 → 跨场景切换（false，自动跳过尾帧，免得把旧房间家具带进新房间）
 * - 其中一段没引用场景资产 → 无法判定跨场景，按同场景处理（true）
 */
export function isSameScene(
  prevPrompt: string,
  currPrompt: string,
  assets: readonly RefAsset[],
): boolean {
  const prevScenes = citedSceneIds(prevPrompt, assets);
  const currScenes = citedSceneIds(currPrompt, assets);
  if (prevScenes.size === 0 || currScenes.size === 0) return true;
  for (const id of prevScenes) {
    if (currScenes.has(id)) return true;
  }
  return false;
}

/**
 * 为当前片段查找可直接接续的「上一段已采用视频尾帧」候选：
 * - 第一段，或上一段既无已采用视频也不在生成中 → none
 * - 上一段与本段属于不同场景 → cross_scene（避免跨房间串景）
 * - 同场景且上一段已有可播放视频 → ready（同时标记 prevRunning 提示上一段是否正在重生成新版）
 * - 同场景且上一段暂无视频但正在生成中 → waiting_prev
 */
export function findTailFrameCandidate(
  segments: readonly Segment[],
  currentId: string,
  assets: readonly RefAsset[],
  promptOverride?: string,
  extraBusyIds?: ReadonlySet<string>,
): TailFrameCandidate {
  const idx = segments.findIndex((item) => item.id === currentId);
  if (idx <= 0) return { state: "none" };
  const prev = segments[idx - 1];
  const curr = segments[idx];
  const take = playableTake(prev);
  const videoUrl = take?.asset?.url;
  const prevBusy = isRunning(prev) || Boolean(extraBusyIds?.has(prev.id));
  if (!take && !prevBusy) return { state: "none" };

  if (!isSameScene(prev.prompt, promptOverride ?? curr.prompt, assets)) {
    return { state: "cross_scene", prevNo: idx };
  }

  if (!take || !videoUrl) {
    return { state: "waiting_prev", prevSegmentId: prev.id, prevNo: idx };
  }

  const sourceKey = `${take.taskId}:${videoUrl}`;
  return {
    state: "ready",
    prevSegmentId: prev.id,
    prevNo: idx,
    prevRunning: prevBusy,
    sourceKey,
    videoUrl,
    cached: getCachedTailFrame(sourceKey),
  };
}

/**
 * 若当前片段的同场景上一段正在生成（包括首次生成、重生成新版，或已在前端串行等待队列中），
 * 返回其信息与进行中的任务 id；
 * 用于顺序串行批量先等上一段出片再提交、以及单段手动提交前的防锁定旧尾帧提醒与一键挂载等待。
 */
export function runningSameScenePrev(
  segments: readonly Segment[],
  currentId: string,
  assets: readonly RefAsset[],
  promptOverride?: string,
  extraBusyIds?: ReadonlySet<string>,
): {
  prevSegmentId: string;
  prevNo: number;
  hasExistingVideo: boolean;
  activeTaskIds: string[];
  queuedInClient: boolean;
} | null {
  const idx = segments.findIndex((item) => item.id === currentId);
  if (idx <= 0) return null;
  const prev = segments[idx - 1];
  const curr = segments[idx];
  const activeTaskIds = prev.takes
    .filter((t) =>
      t.status === "pending" ||
      t.status === "queued" ||
      t.status === "running" ||
      t.status === "finalizing",
    )
    .map((t) => String(t.taskId));
  const queuedInClient = Boolean(extraBusyIds?.has(prev.id));
  if (!isRunning(prev) && activeTaskIds.length === 0 && !queuedInClient) return null;
  if (!isSameScene(prev.prompt, promptOverride ?? curr.prompt, assets)) return null;
  return {
    prevSegmentId: prev.id,
    prevNo: idx,
    hasExistingVideo: playableTake(prev) !== null,
    activeTaskIds,
    queuedInClient,
  };
}

/** MiniMax-H3 六段全参考稿的尾帧接续定义与保留说明 */
export function h3TailFrameLines(
  pictureIndex: number,
  fromNo: number,
): { definition: string; retention: string } {
  const label = `<Picture ${pictureIndex}>`;
  return {
    definition: `${label} is the real rendered ending frame from the immediately preceding segment (#${fromNo}) in the same room; it is the AUTHORITATIVE continuity anchor (taking precedence over any rough storyboard sketch) for exact room geometry, furniture placement, lighting, character wardrobe, left-to-right axis, and each character's exact physical posture (e.g. seated directly on the floor vs standing) at the opening of [Shot 1].`,
    retention: `${label} (ending frame of segment #${fromNo}): partially_preserved - strictly preserve its exact room geometry, table and chair positions, window and door orientation, lighting direction, character outfits and accessories, left-to-right screen positions, and exact character body postures (if a character is on the floor in ${label}, keep them on the floor and never snap them onto a chair) at the start of [Shot 1], then continue naturally into the new action described in detailed_description.`,
  };
}

/** 非 H3 模型（如 Seedance / 通用全能参考）的尾帧接续说明行 */
export function tailFramePromptLine(
  pictureIndex: number,
  fromNo: number,
  lang: "zh" | "en",
): string {
  if (lang === "en") {
    return `<Picture ${pictureIndex}> is the real ending frame of the immediately preceding segment (#${fromNo}) in the same space and overrides any storyboard sketch for posture and wardrobe; strictly preserve its room layout, furniture placement, lighting, character outfits, left-to-right positions, and exact body postures (keep floor-seated characters on the floor, not on a chair) at the start of this clip.`;
  }
  return `图片${pictureIndex}为上一段（第${fromNo}段）视频的真实结尾帧（姿态与服装优先级高于故事板草图），请严格延续该帧的房间布局、桌椅门窗方位、光线方向、人物服装配饰、左右站位及人物真实姿态（原本坐地的保持坐地，不挪到椅子上），再自然衔接本段画面动作。`;
}

/**
 * 提取上一段视频的最后一帧 PNG 并上传为素材（带按视频缓存，失败时优雅降级返回 null，不阻断提交）。
 */
/** 非 WebCodecs 环境（例如局域网 HTTP 访问）下的轻量兜底：用隐藏 <video> 定位到结尾帧截图 */
async function grabLastFrameViaVideo(src: string, fileName: string): Promise<File> {
  if (typeof document === "undefined") throw new Error("no-dom");
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = src;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), 15_000);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error("load-error"));
      };
    });
    const target = Number.isFinite(video.duration) && video.duration > 0.08 ? video.duration - 0.05 : 0;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("seek-timeout")), 10_000);
      video.onseeked = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error("seek-error"));
      };
      video.currentTime = target;
    });
    const w = video.videoWidth || 720;
    const h = video.videoHeight || 1280;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no-2d");
    ctx.drawImage(video, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("no-blob");
    return new File([blob], fileName, { type: "image/png" });
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

export async function ensureTailFrameAsset(
  candidate: Extract<TailFrameCandidate, { state: "ready" }>,
): Promise<TailFrameAsset | null> {
  const hit = getCachedTailFrame(candidate.sourceKey);
  if (hit) return hit;

  const fileName = `seg-${candidate.prevNo}-tail.png`;
  let file: File | null = null;
  if (supportsTrim()) {
    try {
      file = await grabFrame(frameEngine, {
        src: candidate.videoUrl,
        spec: "last",
        fileName,
      });
    } catch {
      file = null;
    }
  }
  if (!file) {
    try {
      file = await grabLastFrameViaVideo(candidate.videoUrl, fileName);
    } catch {
      return null;
    }
  }

  try {
    const uploaded = await uploadAsset(file);
    const asset: TailFrameAsset = {
      assetId: String(uploaded.id),
      url: uploaded.url,
      fromNo: candidate.prevNo,
      sourceKey: candidate.sourceKey,
    };
    setCachedTailFrame(asset);
    return asset;
  } catch {
    return null;
  }
}
