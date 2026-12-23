import i18n from "i18next";
import { Fragment } from "react";
import { AudioLines, Box, Film, Grid2x2, Image as ImageIcon, User, X } from "lucide-react";

import { MediaPreview } from "@/components/canvas/media-preview";
import { StatusPill } from "@/components/drama/status-pill";
import { cn } from "@/lib/utils";
import type { RefView } from "@/utils/drama/segment-input";

import { useStudio } from "./use-studio";

const TYPE_ICON = { character: User, scene: ImageIcon, prop: Box, audio: AudioLines } as const;

/** 参考素材条上的一项：缩略图 + 名字 + 状态标记（只用文字 / 角色卡声音未生效 / 失效 / 被截断） */
function Chip({ view }: { view: RefView }) {
  const { assets } = useStudio();
  const asset = assets.find((item) => item.id === view.id);
  const Icon = TYPE_ICON[view.type ?? "scene"];
  const dead = view.state === "dead";
  return (
    <span
      className={cn(
        "bg-muted inline-flex h-[30px] items-center gap-1.5 rounded-lg pr-2 pl-[3px] text-xs",
        dead && "bg-destructive/10 text-destructive",
      )}
    >
      <span className="bg-background/60 text-muted-foreground grid size-6 shrink-0 place-items-center overflow-hidden rounded-md">
        {asset?.src && !dead && asset.kind !== "audio" ? (
          <MediaPreview src={asset.src} mode="thumb" fit="cover" draggable={false} />
        ) : (
          <Icon className="size-3.5" />
        )}
      </span>
      <span className={cn("max-w-32 truncate", dead && "line-through")}>{view.label}</span>
      {view.state === "audio" && (
        <AudioLines
          className="text-muted-foreground size-3.5"
          aria-label={i18n.t("presets:studio.referenceAudio")}
        />
      )}
      {dead && (
        <StatusPill tone="destructive" className="h-4 text-[10px]">
          {i18n.t("presets:studio.unavailableRef")}
        </StatusPill>
      )}
      {view.state === "text" && (
        <StatusPill tone="warning" className="h-4 text-[10px]">
          {i18n.t("presets:studio.textOnly")}
        </StatusPill>
      )}
      {view.truncated && (
        <StatusPill tone="warning" className="h-4 text-[10px]">
          {i18n.t("presets:studio.partiallyIncluded")}
        </StatusPill>
      )}
      {view.voice === "ignored" && (
        <StatusPill tone="warning" className="h-4 text-[10px]">
          {i18n.t("presets:studio.characterVoiceInactive")}
        </StatusPill>
      )}
      {view.voice === "dropped" && (
        <StatusPill tone="warning" className="h-4 text-[10px]">
          {i18n.t("presets:studio.voiceOmitted")}
        </StatusPill>
      )}
      {view.voice === "invalid" && (
        <StatusPill tone="destructive" className="h-4 text-[10px]">
          {i18n.t("presets:studio.voiceUnavailable")}
        </StatusPill>
      )}
    </span>
  );
}

/** 同一时刻只放一路试听，点新的先停上一路 */
let preview: HTMLAudioElement | null = null;

function playVoice(src: string) {
  preview?.pause();
  preview = new Audio(src);
  void preview.play().catch(() => {
    preview = null;
  });
}

/**
 * 角色卡音色单独一条素材：角色卡上绑的音色会作为参考音频进 input.audios，
 * 和参考图一样要能在素材条里看见、能试听，不然只看角色 chip 上的小图标判断不了带没带。
 */
/** 角色音色的音频条目：显示「角色名 · 音色名」，老数据没有音色名时退回「角色名 · 音色」。 */
function VoiceChip({ label, name, src }: { label: string; name?: string; src: string }) {
  const voiceName = name?.trim() ?? "";
  const text = voiceName
    ? `${label} · ${voiceName}`
    : i18n.t("presets:studio.unnamedVoice", { label });
  return (
    <button
      type="button"
      aria-label={i18n.t("presets:studio.sampleVoice", { text })}
      title={i18n.t("presets:studio.sampleVoiceHint")}
      onClick={() => playVoice(src)}
      className="bg-muted hover:bg-accent focus-visible:ring-ring/60 inline-flex h-[30px] items-center gap-1.5 rounded-lg pr-2 pl-[3px] text-xs outline-none focus-visible:ring-2"
    >
      <span className="bg-background/60 text-muted-foreground grid size-6 shrink-0 place-items-center rounded-md">
        <AudioLines className="size-3.5" />
      </span>
      <span className="max-w-40 truncate">{text}</span>
    </button>
  );
}

/**
 * 参考素材条最前面的故事板：带入时是第一张参考图，可以本次关掉；过期、模型不收、没有故事板都标在芯片上。
 */
function BoardChip() {
  const { plan, selected, board: ref, setBoardOff } = useStudio();
  if (!plan || !selected) return null;
  const { state, reason } = plan.board;
  if (state === "none") {
    return (
      <span className="bg-muted text-muted-foreground inline-flex h-[30px] items-center gap-1.5 rounded-lg px-2 text-xs">
        <Grid2x2 className="size-3.5" />
        {i18n.t("presets:studio.noStoryboardRef")}
      </span>
    );
  }
  const off = state === "off";
  return (
    <span
      title={reason || undefined}
      className={cn(
        "bg-muted ring-primary/40 inline-flex h-[30px] items-center gap-1.5 rounded-lg pr-1 pl-[3px] text-xs ring-1",
        (off || state === "unsupported") && "opacity-60 ring-0",
      )}
    >
      <span className="bg-background/60 text-muted-foreground grid size-6 shrink-0 place-items-center overflow-hidden rounded-md">
        {ref ? (
          <MediaPreview src={ref.src} mode="thumb" fit="cover" draggable={false} />
        ) : (
          <Grid2x2 className="size-3.5" />
        )}
      </span>
      {i18n.t("presets:studio.storyboard")}
      {state === "stale" && (
        <StatusPill tone="warning" className="h-4 text-[10px]">
          {i18n.t("presets:studio.staleBadge")}
        </StatusPill>
      )}
      {state === "unsupported" && (
        <StatusPill tone="warning" className="h-4 text-[10px]">
          {i18n.t("presets:studio.notIncluded")}
        </StatusPill>
      )}
      {off ? (
        <button
          type="button"
          onClick={() => setBoardOff(false)}
          className="text-primary hover:bg-background/60 rounded-md px-1.5 py-0.5"
        >
          {i18n.t("presets:studio.includeStoryboard")}
        </button>
      ) : (
        <button
          type="button"
          aria-label={i18n.t("presets:studio.omitStoryboard")}
          title={i18n.t("presets:studio.omitStoryboard")}
          onClick={() => setBoardOff(true)}
          className="text-muted-foreground hover:bg-background/60 hover:text-foreground grid size-5 place-items-center rounded-md"
        >
          <X className="size-3" />
        </button>
      )}
    </span>
  );
}

/**
 * 参考素材条：按提示词里的 @ 解析出这次会带上的参考图 / 音频，标出「只用文字」「角色卡声音未生效」，
 * 右上角是 n/上限（参考图张数、参考音频条数）。不另列说明文字，状态都标在每个素材上。
 * 解析规则见 utils/drama/segment-input.ts。
 */

/**
 * 同场景自动尾帧接续芯片：上一段已有采用视频且与本段同场景时，提交视频前自动抽取上一段最后一帧
 * 作为空间/家具/服装/站位连续性参考图；跨场景自动跳过。
 */
function TailFrameChip() {
  const { plan, selected, tailFrame, tailFrameOff, setTailFrameOff } = useStudio();
  if (!plan || !selected || tailFrame.state === "none") return null;
  if (tailFrame.state === "cross_scene") {
    return (
      <span
        title={`第 ${tailFrame.prevNo} 段与本段属于不同场景，已自动跳过尾帧接续以免串景`}
        className="bg-muted text-muted-foreground inline-flex h-[30px] items-center gap-1.5 rounded-lg px-2 text-xs opacity-65"
      >
        <Film className="size-3.5" />
        跨场景·不接尾帧
      </span>
    );
  }
  if (tailFrame.state === "waiting_prev") {
    return (
      <span
        title={`第 ${tailFrame.prevNo} 段正在生成中；等第 ${tailFrame.prevNo} 段出片后再生成本段（或使用顺序串行批量），将自动带入其最新尾帧`}
        className="bg-amber-500/12 text-amber-500 ring-amber-500/40 inline-flex h-[30px] items-center gap-1.5 rounded-lg px-2 text-xs ring-1"
      >
        <Film className="size-3.5" />
        第{tailFrame.prevNo}段生成中·待接尾帧
      </span>
    );
  }
  const unsupported = plan.op !== "omni" || plan.imageMax <= 0;
  const slotFull = !unsupported && !tailFrame.cached && plan.imageCount >= plan.imageMax;
  const off = tailFrameOff || unsupported || slotFull;
  return (
    <span
      title={
        unsupported
          ? "当前模型不支持全能参考图，未带入尾帧"
          : slotFull
            ? `本段参考图已满 ${plan.imageMax} 张，将自动跳过尾帧以免超限`
            : off
              ? `已关闭自动接续第 ${tailFrame.prevNo} 段尾帧`
              : tailFrame.prevRunning
                ? `第 ${tailFrame.prevNo} 段正在重生成新版：现在提交会锁定旧版尾帧，建议等第 ${tailFrame.prevNo} 段出片（会自动采用新版）后再提交，或使用顺序串行批量`
                : `生成时自动抽取第 ${tailFrame.prevNo} 段尾帧作为空间与站位连续性参考图`
      }
      className={cn(
        "bg-muted inline-flex h-[30px] items-center gap-1.5 rounded-lg pr-1 pl-[3px] text-xs ring-1",
        tailFrame.prevRunning && !off ? "ring-amber-500/60 text-amber-400" : "ring-primary/40",
        off && "opacity-60 ring-0",
      )}
    >
      <span className="bg-background/60 text-muted-foreground grid size-6 shrink-0 place-items-center overflow-hidden rounded-md">
        {tailFrame.cached?.url ? (
          <MediaPreview src={tailFrame.cached.url} mode="thumb" fit="cover" draggable={false} />
        ) : (
          <Film className="size-3.5" />
        )}
      </span>
      {slotFull
        ? "图位已满·不接尾帧"
        : tailFrame.prevRunning && !off
          ? `接续第${tailFrame.prevNo}段尾帧（新版生成中）`
          : `接续第${tailFrame.prevNo}段尾帧`}
      {!unsupported && !slotFull &&
        (tailFrameOff ? (
          <button
            type="button"
            onClick={() => setTailFrameOff(false)}
            className="text-primary hover:bg-background/60 rounded-md px-1.5 py-0.5"
          >
            带上
          </button>
        ) : (
          <button
            type="button"
            aria-label="本次不接续上段尾帧"
            title="本次不接续上段尾帧"
            onClick={() => setTailFrameOff(true)}
            className="text-muted-foreground hover:bg-background/60 hover:text-foreground grid size-5 place-items-center rounded-md"
          >
            <X className="size-3" />
          </button>
        ))}
    </span>
  );
}

export function RefsBar() {
  const { plan, assets } = useStudio();
  if (!plan) return null;
  return (
    <section aria-label={i18n.t("presets:studio.referenceAssets")}>
      <div className="mb-2 flex items-center gap-2">
        <span className="text-muted-foreground text-xs">
          {i18n.t("presets:studio.referenceAssets")}
        </span>
        {plan.imageMax > 0 && (
          <StatusPill
            tone={plan.imageCount >= plan.imageMax ? "warning" : "muted"}
            className="tabular-nums"
          >
            {i18n.t("presets:studio.imageCapacity", { count: plan.imageCount, max: plan.imageMax })}
          </StatusPill>
        )}
        {plan.audioMax > 0 && plan.audioCount > 0 && (
          <StatusPill
            tone={plan.audioCount >= plan.audioMax ? "warning" : "muted"}
            className="tabular-nums"
          >
            {i18n.t("presets:studio.audioCapacity", { count: plan.audioCount, max: plan.audioMax })}
          </StatusPill>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <BoardChip />
        <TailFrameChip />
        {plan.refs.map((view) => {
          const voice = assets.find((item) => item.id === view.id)?.character?.voice;
          return (
            <Fragment key={view.id}>
              <Chip view={view} />
              {view.voice === "used" && voice?.mode === "audio" && voice.src && (
                <VoiceChip label={view.label} name={voice.name} src={voice.src} />
              )}
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}
