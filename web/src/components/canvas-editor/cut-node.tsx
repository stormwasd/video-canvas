import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Position, useReactFlow, useStore } from "@xyflow/react";
import { AudioLines, PanelsTopLeft, Scissors, Loader2 } from "lucide-react";
import { NodeCard } from "@/components/canvas";
import { BaseNodeContent } from "@/components/canvas/base-node";
import { Button } from "@/components/ui/button";
import { emptyTimeline } from "@/components/timeline-editor/model";
import type { EditorClip } from "@/components/timeline-editor/types";
import { useCanvasReadOnly } from "@/utils/canvas/read-only";
import { cutSummary, cutClipHost, cutMediaForCanvas } from "@/utils/canvas/cut-timeline";
import { formatMediaDuration } from "@/utils/canvas/media-lod";
import type { CanvasNode, CanvasNodeData } from "@/types";
import { useCutEditor } from "./cut-editor";

const EMPTY = emptyTimeline();

/** 静止的视频封面定位到裁剪入点，竖屏素材等比显示。 */
function Cover({ clip, url }: { clip: EditorClip; url: string | null }) {
  const { t } = useTranslation("canvas");
  const [failed, setFailed] = useState(false);
  if (failed || !url) return <span>{t("cutNode.coverUnavailable")}</span>;
  const cls = "absolute inset-0 size-full object-contain";
  if (clip.type === "image")
    return (
      <img
        className={cls}
        src={url}
        alt={t("cutNode.cover")}
        draggable={false}
        onError={() => setFailed(true)}
      />
    );
  return (
    <video
      className={cls}
      muted
      playsInline
      preload="metadata"
      src={url + "#t=" + (clip.inMs / 1000 || 0.001)}
      aria-label={t("cutNode.cover")}
      onError={() => setFailed(true)}
    />
  );
}

export function CutCanvasNode({ id, data }: { id: string; data: CanvasNodeData }) {
  const { t } = useTranslation("canvas");
  const readOnly = useCanvasReadOnly();
  const { updateNodeData } = useReactFlow<CanvasNode>();
  const editor = useCutEditor();
  const timeline = data.timeline ?? EMPTY;
  const { count, cover, durationMs, audioOnly } = cutSummary(timeline);
  const followId = cover && cutClipHost(cover)?.followNodeId;
  const source = useStore<CanvasNodeData | undefined>((state) => {
    if (!followId) return;
    const incoming = state.connectionLookup.get(`${id}-target`);
    if (!incoming || !Array.from(incoming.values()).some((edge) => edge.source === followId))
      return;
    const source = state.nodeLookup.get(followId);
    return source?.type === "canvas" ? (source.data as CanvasNodeData) : undefined;
  });
  const coverUrl = cover ? cutMediaForCanvas(cover, source).url : null;
  const Icon = audioOnly ? AudioLines : PanelsTopLeft;
  return (
    <NodeCard
      title={data.label}
      icon={<Scissors />}
      width={320}
      onRename={readOnly ? undefined : (label) => updateNodeData(id, { label })}
      handles={[
        { type: "target", position: Position.Left },
        {
          type: "source",
          position: Position.Right,
          hidden: !data.assetId || !data.src,
          label: t("cutNode.output"),
        },
      ]}
    >
      <BaseNodeContent className="gap-0">
        <div className="bg-muted text-muted-foreground relative flex aspect-video flex-col items-center justify-center gap-2 text-sm">
          {cover ? (
            <Cover
              key={JSON.stringify([cover.id, cover.inMs, coverUrl])}
              clip={cover}
              url={coverUrl}
            />
          ) : (
            <>
              <Icon className="size-6" />
              {audioOnly
                ? t("cutNode.audioOnly")
                : count
                  ? t("cutNode.noVisual")
                  : t("cutNode.empty")}
            </>
          )}
        </div>
        <div className="flex items-center justify-between p-3">
          <span className="text-muted-foreground text-xs tabular-nums">
            {t("cutNode.summary", {
              count,
              duration: (formatMediaDuration(durationMs) ?? "0:00").padStart(5, "0"),
            })}
          </span>
          {editor?.busy.has(id) && (
            <Loader2
              aria-label={t("cutNode.exporting")}
              className="text-muted-foreground size-4 animate-spin motion-reduce:animate-none"
            />
          )}
          <Button size="sm" className="nodrag nopan" onClick={() => editor?.enter(id)}>
            {t("cutNode.openEditor")}
          </Button>
        </div>
      </BaseNodeContent>
    </NodeCard>
  );
}
