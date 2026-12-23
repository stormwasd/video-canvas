// 画布媒体探测：下载节点当前产物（或指定素材），用本地 ffprobe 输出技术摘要。
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { cliText as t } from "../locale.ts";
import { APIError, isUnsignedInteger } from "../client.ts";
import type { Args, Canvas, Ctx } from "../types.ts";
import { downloadAsset } from "./asset-download.ts";
import { fetchCanvas } from "./canvas.ts";
import { stringFlag } from "./args.ts";
import { emit } from "./shared.ts";

const run = promisify(execFile);
const sourceLimit = 200 * 1024 * 1024;
const usage = t(
  "用法：canvas media inspect <画布> <节点> 或 canvas media inspect --asset <素材ID> [--canvas <画布>]",
  "Usage: canvas media inspect CANVAS NODE or canvas media inspect --asset ID [--canvas CANVAS]",
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function uint64AssetId(value: unknown): string | undefined {
  return typeof value === "string" && isUnsignedInteger(value) ? value : undefined;
}

/** 与前端 readGeneratedOutputs 一致：旧画布没有 outputs 时，用 src + assetId 兜底一版。 */
function readGeneratedOutputs(data: Record<string, unknown>): Record<string, unknown>[] {
  const outputs = Array.isArray(data.outputs) ? data.outputs.filter(isRecord) : [];
  if (outputs.length) return outputs;
  const imported = Array.isArray(data.importedOutputs) ? data.importedOutputs.filter(isRecord) : [];
  if (imported.length) return [];
  if (!data.src || !data.assetId || String(data.src).startsWith("blob:")) return [];
  return [
    {
      id: data.assetId,
      assetId: data.assetId,
      src: data.src,
      mediaType: data.mediaType ?? "image",
    },
  ];
}

/** 与前端 readOutputs 一致：导入版本排在生成版本之前。 */
function readOutputs(data: Record<string, unknown>): Record<string, unknown>[] {
  const generated = readGeneratedOutputs(data);
  const imported = Array.isArray(data.importedOutputs) ? data.importedOutputs.filter(isRecord) : [];
  return imported.length ? [...imported, ...generated] : generated;
}

/** 与前端 activeOutputIdOf 一致：当前版本缺失时认最后一版，显式未选择则不回落。 */
function activeOutput(data: Record<string, unknown>): Record<string, unknown> | undefined {
  const outputs = readOutputs(data);
  if (data.activeOutputId) {
    const active = outputs.find((item) => String(item.id) === String(data.activeOutputId));
    if (active) return active;
  }
  if (data.outputSelection === "none") return undefined;
  return outputs.at(-1);
}

function nodeAsset(snapshot: Canvas, nodeId: string) {
  const data = snapshot.payload_json?.nodes?.find((node) => node.id === nodeId)?.data;
  if (!data || (data.kind !== "audio" && data.kind !== "video" && data.kind !== "image")) {
    throw new APIError(-1, t("请选择含素材的媒体节点", "Select a media node with an asset"), 2);
  }
  const output = activeOutput(data as Record<string, unknown>);
  const rawId = output?.assetId;
  const assetId = typeof rawId === "number" && Number.isSafeInteger(rawId) ? String(rawId) : rawId;
  const valid = uint64AssetId(assetId);
  if (!valid)
    throw new APIError(
      -1,
      t("节点没有可读的已确认素材", "No confirmed asset selected on this node"),
      2,
    );
  return { assetId: valid, kind: data.kind };
}

function positiveInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}

function ratio(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const parts = value.split("/");
  const numerator = Number(parts[0]);
  const denominator = parts.length === 2 ? Number(parts[1]) : 1;
  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    numerator <= 0 ||
    denominator <= 0
  )
    return null;
  return Math.round((numerator / denominator) * 1000) / 1000;
}

function secondsToMs(value: unknown): number | null {
  const parsed = typeof value === "string" || typeof value === "number" ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 1000) : null;
}

async function ffprobe(file: string): Promise<{
  probe: Record<string, unknown> | null;
  probeError?: string;
}> {
  try {
    const { stdout } = await run(
      "ffprobe",
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        file,
      ],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
    );
    try {
      const parsed: unknown = JSON.parse(stdout);
      if (!isRecord(parsed))
        return {
          probe: null,
          probeError: t("ffprobe 输出不是有效对象", "Expected an object from ffprobe"),
        };
      return { probe: parsed };
    } catch {
      return {
        probe: null,
        probeError: t("ffprobe 输出不是合法 JSON", "Invalid JSON from ffprobe"),
      };
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new APIError(
        -1,
        t(
          "本地媒体探测需要安装 FFprobe（通常随 FFmpeg 一起安装）",
          "Install ffprobe (usually included with FFmpeg) to inspect media",
        ),
        409,
      );
    }
    return {
      probe: null,
      probeError: t(
        "媒体探测失败，请检查文件格式和完整性",
        "Media inspection failed. Check the file format and integrity.",
      ),
    };
  }
}

function summarize(
  probe: Record<string, unknown> | null,
  mime: string,
  fallbackKind: string | undefined,
) {
  const streams = Array.isArray(probe?.streams) ? probe.streams.filter(isRecord) : [];
  const disposition = (stream: Record<string, unknown>, name: string) =>
    isRecord(stream.disposition) && Number(stream.disposition[name]) === 1;
  const videoStreams = streams.filter((stream) => stream.codec_type === "video");
  const covers = videoStreams.filter((stream) => disposition(stream, "attached_pic"));
  const video = videoStreams.find((stream) => !disposition(stream, "attached_pic"));
  const audios = streams.filter((stream) => stream.codec_type === "audio");
  // 优先默认音轨，没有再取第一路；CLI 没有指定语言的输入。
  const audio = audios.find((stream) => disposition(stream, "default")) ?? audios[0];
  const format = isRecord(probe?.format) ? probe.format : {};
  const width = positiveInt(video?.width);
  const height = positiveInt(video?.height);
  const durationMs =
    secondsToMs(format.duration) ?? secondsToMs(video?.duration) ?? secondsToMs(audio?.duration);
  const fps = ratio(video?.avg_frame_rate) ?? ratio(video?.r_frame_rate);
  const videoCodec =
    typeof video?.codec_name === "string" && video.codec_name ? video.codec_name : null;
  const audioCodec =
    typeof audio?.codec_name === "string" && audio.codec_name ? audio.codec_name : null;
  const hasVideo = Boolean(video);
  const hasAudio = Boolean(audio);
  const hasCover = covers.length > 0;
  const lower = mime.toLowerCase();
  const kind = lower.startsWith("image/")
    ? "image"
    : lower.startsWith("audio/")
      ? "audio"
      : lower.startsWith("video/")
        ? "video"
        : (fallbackKind ?? (hasVideo ? "video" : hasAudio ? "audio" : "unknown"));
  return {
    width,
    height,
    durationMs,
    fps,
    videoCodec,
    audioCodec,
    hasVideo,
    hasAudio,
    hasCover,
    kind,
  };
}

export async function canvasMediaInspect(ctx: Ctx, args: Args): Promise<void> {
  const assetFlag = args.flags.asset;
  let assetId: string | undefined;
  let canvasId: string | undefined;
  let nodeId: string | undefined;
  let fallbackKind: string | undefined;

  if (assetFlag !== undefined) {
    if (args.positional.length > 1) throw new APIError(-1, usage, 2);
    assetId = uint64AssetId(stringFlag(args.flags, "asset", usage));
    if (!assetId)
      throw new APIError(
        -1,
        t("素材 ID 需要 1–20 位正整数", "Expected a positive unsigned 64-bit asset ID"),
        2,
      );
    const scope =
      args.positional[0] ??
      (args.flags.canvas === undefined ? undefined : stringFlag(args.flags, "canvas", usage));
    if (args.positional.length === 1 && args.flags.canvas !== undefined) {
      throw new APIError(
        -1,
        t("画布编号给一个即可（位置参数或 --canvas）", "Specify the canvas only once"),
        2,
      );
    }
    canvasId = scope;
  } else {
    if (
      args.flags.canvas !== undefined ||
      args.positional.length !== 2 ||
      args.positional.some((value) => !value)
    ) {
      throw new APIError(-1, usage, 2);
    }
    const canvas = await fetchCanvas(ctx, args.positional[0] as string);
    const resolved = nodeAsset(canvas, args.positional[1] as string);
    assetId = resolved.assetId;
    canvasId = canvas.id;
    nodeId = args.positional[1];
    fallbackKind = resolved.kind;
  }

  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "vc-inspect-"));
  try {
    const downloaded = await downloadAsset(
      ctx,
      assetId,
      path.join(directory, "media"),
      canvasId,
      sourceLimit,
    );
    const { probe, probeError } = await ffprobe(downloaded.path);
    const summary = summarize(probe, downloaded.mime, fallbackKind);
    const dimensions = summary.width > 0 && summary.height > 0;
    // 只按探测结果和媒体类型判断主流，不代表实际解码成功。
    const playable =
      !probeError &&
      probe !== null &&
      (summary.kind === "image"
        ? dimensions
        : summary.kind === "video"
          ? summary.hasVideo && dimensions
          : summary.kind === "audio"
            ? summary.hasAudio && (summary.durationMs !== null || Boolean(summary.audioCodec))
            : false);
    const data = {
      assetId,
      ...(canvasId ? { canvasId } : {}),
      ...(nodeId ? { nodeId } : {}),
      mime: downloaded.mime,
      sizeBytes: downloaded.byteSize,
      kind: summary.kind,
      playable,
      width: summary.width,
      height: summary.height,
      durationMs: summary.durationMs,
      fps: summary.fps,
      hasVideo: summary.hasVideo,
      hasAudio: summary.hasAudio,
      hasCover: summary.hasCover,
      videoCodec: summary.videoCodec,
      audioCodec: summary.audioCodec,
      ...(probeError ? { probeError } : {}),
    };
    const lines = [
      t(`素材 ${assetId}`, `Asset ${assetId}`) +
        (nodeId ? t(`（节点 ${nodeId}）`, ` (node ${nodeId})`) : ""),
      `  ${downloaded.mime} · ${downloaded.byteSize} ${t("字节", "bytes")}`,
    ];
    if (dimensions)
      lines.push(
        `  ${t("分辨率", "Resolution")}  ${summary.width}×${summary.height}${summary.fps !== null ? ` @ ${summary.fps}fps` : ""}`,
      );
    if (summary.durationMs !== null)
      lines.push(`  ${t("时长", "Duration")}  ${(summary.durationMs / 1000).toFixed(3)}s`);
    if (summary.videoCodec) lines.push(`  ${t("画面编码", "Visual codec")}  ${summary.videoCodec}`);
    if (probeError) lines.push(`  ${probeError}`);
    else {
      lines.push(
        `  ${t("音轨", "Audio")}  ${summary.audioCodec ?? (summary.hasAudio ? t("有", "present") : t("无", "none"))}`,
      );
      if (summary.hasCover) lines.push(t("  含封面", "  Includes cover art"));
      lines.push(
        playable
          ? t(
              "  已检测到主媒体流，未验证完整解码",
              "  Main stream detected. Full decoding has not been verified.",
            )
          : t("  未检测到可用的主媒体流", "  No usable main stream detected"),
      );
    }
    emit(ctx, data, lines.join("\n"));
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}
