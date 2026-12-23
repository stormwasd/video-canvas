import i18n from "i18next";

import type { AssetDto } from "@/api/asset/type";
import { clipLength, MAX_IMAGE_MS, timelineEnd } from "@/components/timeline-editor/model";
import type { EditorClip, ClipMedia, EditorTimeline } from "@/components/timeline-editor/types";
import type { CanvasNodeData } from "@/types";
import { assetClip, thumbUrlOf } from "@/utils/drama/timeline";
import { activeOutputIdOf, readOutputs } from "@/utils/canvas/outputs";

type CutClipHost = {
  assetId?: string;
  src?: string;
  followNodeId?: string;
  label?: string;
  durationMs?: number;
};

export const cutClipHost = (clip: EditorClip) => clip.host as CutClipHost | null;

function adoptedCutOutput(source?: CanvasNodeData) {
  if (source) return readOutputs(source).find((item) => item.id === activeOutputIdOf(source));
}

export function resolveCutExportTimeline(
  timeline: EditorTimeline,
  sourceOf: (id: string) => CanvasNodeData | undefined,
): EditorTimeline | null {
  const tracks = [];
  for (const track of timeline.tracks) {
    if (track.hidden && (track.kind === "overlay" || track.kind === "text")) {
      tracks.push({ ...track, clips: [] });
      continue;
    }
    const clips = [];
    for (const clip of track.clips) {
      if (track.kind === "audio" && (track.muted || clip.muted || clip.volume === 0)) continue;
      const host = cutClipHost(clip);
      if (clip.type === "text" || !host?.followNodeId) {
        clips.push(clip);
        continue;
      }
      const selected = adoptedCutOutput(sourceOf(host.followNodeId));
      if (!selected?.assetId) return null;
      clips.push({ ...clip, host: { ...host, assetId: selected.assetId } });
    }
    tracks.push({ ...track, clips });
  }
  return { tracks };
}

/** 放上轨时保存素材引用和时长，断开来源节点后仍能继续剪。 */
export function cutClip(asset: AssetDto, label: string): EditorClip {
  const clip = assetClip(asset);
  return {
    ...clip,
    ref: null,
    host: {
      assetId: asset.id,
      src: asset.url,
      label,
      durationMs: asset.kind === "image" ? MAX_IMAGE_MS : clip.outMs,
    },
  };
}

/** 编辑器创建的文字片段没有素材引用，导入时缺失的素材也保留原有时长。 */
export function cutMedia(clip: EditorClip): ClipMedia {
  const host = cutClipHost(clip);
  const url = host?.src || null;
  return {
    state: url || clip.type === "text" ? "ready" : "broken",
    url,
    label: clip.text?.text || host?.label || i18n.t("canvas:cutTimeline.broken"),
    durationMs: host?.durationMs || clipLength(clip),
    thumbUrl: url && clip.type !== "text" ? thumbUrlOf(url, clip.type) : null,
  };
}

/** Imported clips with followNodeId resolve the connected node's currently adopted version. */
export function cutMediaForCanvas(clip: EditorClip, source?: CanvasNodeData): ClipMedia {
  const host = cutClipHost(clip);
  if (!host?.followNodeId) return cutMedia(clip);
  const output = adoptedCutOutput(source);
  if (!output) {
    return {
      state: source ? "placeholder" : "broken",
      url: null,
      durationMs: host.durationMs || clipLength(clip),
      label: source?.label || host.label || i18n.t("canvas:cutTimeline.noAdopted"),
      thumbUrl: null,
    };
  }
  const mediaKind = clip.type === "audio" ? "audio" : clip.type === "image" ? "image" : "video";
  return {
    state: "ready",
    url: output.src,
    durationMs: host.durationMs || clipLength(clip),
    label: host.label || i18n.t("canvas:cutTimeline.canvasMedia"),
    thumbUrl: thumbUrlOf(output.src, mediaKind),
  };
}

/** 取时间线上最早的可见镜头；相同起点优先取上层轨道。 */
export function cutSummary(timeline: EditorTimeline) {
  let cover: EditorClip | null = null;
  let count = 0;
  let audioOnly = true;
  for (const track of timeline.tracks) {
    count += track.clips.length;
    for (const clip of track.clips) {
      if (clip.type !== "audio") audioOnly = false;
      if (
        track.hidden ||
        clip.overlay?.opacity === 0 ||
        (clip.type !== "video" && clip.type !== "image")
      )
        continue;
      if (!cover || clip.startMs < cover.startMs) cover = clip;
    }
  }
  return { cover, count, audioOnly: count > 0 && audioOnly, durationMs: timelineEnd(timeline) };
}
