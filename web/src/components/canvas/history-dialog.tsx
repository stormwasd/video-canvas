import { useCallback, useMemo, useState } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useNodesData, useReactFlow } from "@xyflow/react";
import { motion } from "motion/react";
import {
  AudioLines,
  Ban,
  CircleX,
  Copy,
  Download,
  Ellipsis,
  ImagePlus,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  X,
  ZoomIn,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCanvasHistoryContext } from "@/hooks/use-canvas-history";
import { boundSegmentVideo } from "@/utils/drama/segment-video";
import { updateSegment } from "@/api/drama";
import { dramaErrorMessage } from "@/api/drama/errors";
import { useCanvasReadOnly } from "@/utils/canvas/read-only";
import { useNow } from "@/hooks/use-now";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useNodeHistoryStore } from "@/store/node-history";
import { useTasksStore } from "@/store/tasks";
import type { CanvasEdge, CanvasNode, NodeOutput } from "@/types";
import { downloadMedia, downloadName } from "@/utils/canvas/download";
import { activeOutputIdOf, readOutputs, selectOutput } from "@/utils/canvas/outputs";
import type { PreviewItem } from "@/utils/canvas/preview-items";
import { buildVersionNodes, canSetMain, recentFailedTasks } from "@/utils/canvas/versions";
import { cancelTasks } from "@/utils/tasks/gateway";
import { cancelableTaskIds } from "@/utils/tasks/status";
import { pendingTileTitles } from "@/utils/canvas/history-pending";

import { MediaLightbox, type LightboxTarget } from "./media-lightbox";
import { MediaPreview, VideoPoster } from "./media-preview";

/** 一次「添加到画布」超过这个数先确认，免得一下子铺满画布 */
const ADD_CONFIRM_OVER = 8;

/** 悬停工具条 / 菜单按钮的统一外观 */
const TOOL_BUTTON =
  "grid size-6.5 place-items-center rounded-[7px] text-white outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/70";

/** 格子里的图：图片缩略图、视频封面、音频图标 */
function TileMedia({ output }: { output: NodeOutput }) {
  if (output.mediaType === "image")
    return <MediaPreview src={output.src} mode="thumb" fit="contain" draggable={false} />;
  if (output.mediaType === "video") return <VideoPoster src={output.src} iconClassName="size-6" />;
  return (
    <span className="text-muted-foreground grid size-full place-items-center">
      <AudioLines className="size-8" />
    </span>
  );
}

type TileProps = {
  output: NodeOutput;
  index: number;
  current: boolean;
  /** 全屏层里：主图用角标，弹窗里用「当前图片」条 */
  fullscreen?: boolean;
  disabledReason: string | null;
  onPick: () => void;
  onZoom: () => void;
  onAdd: () => void;
};

/** 一版结果：单击设为主图，悬停出放大 / 复制 / 下载 / 添加到画布 */
function Tile({
  output,
  index,
  current,
  fullscreen,
  disabledReason,
  onPick,
  onZoom,
  onAdd,
}: TileProps) {
  const { t } = useTranslation("canvas");
  const isImage = output.mediaType === "image";
  const isAudio = output.mediaType === "audio";
  const stemLabel =
    output.stem === "vocals"
      ? t("historyDialog.stem.vocals")
      : output.stem === "accompaniment"
        ? t("historyDialog.stem.accompaniment")
        : null;
  const selectionLabel = isAudio ? t("historyDialog.currentAudio") : t("historyDialog.currentMain");
  const stop = (fn: () => void) => (event: React.SyntheticEvent) => {
    event.stopPropagation();
    fn();
  };
  const copyImage = async () => {
    try {
      const blob = await (await fetch(output.src)).blob();
      await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
      toast.success(t("historyDialog.copied"));
    } catch {
      toast.error(t("historyDialog.copyFailed"));
    }
  };
  const tileName = stemLabel ?? t("historyDialog.versionN", { n: index + 1 });
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={current}
      aria-label={
        current
          ? t("historyDialog.tileCurrent", { name: tileName, selection: selectionLabel })
          : tileName
      }
      title={
        disabledReason ??
        (current
          ? selectionLabel
          : isAudio
            ? t("historyDialog.setCurrentAudio")
            : t("historyDialog.setMain"))
      }
      data-history-tile
      onClick={onPick}
      onDoubleClick={fullscreen ? onZoom : undefined}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onPick();
        }
      }}
      className={cn(
        "group/tile bg-muted/40 focus-visible:ring-foreground relative aspect-square overflow-hidden rounded-xl outline-none ring-1 ring-white/12 transition-shadow hover:ring-white/35 focus-visible:ring-2",
        disabledReason ? "cursor-not-allowed" : "cursor-pointer",
        current && "ring-2 ring-white hover:ring-white",
      )}
    >
      <TileMedia output={output} />
      {stemLabel && (
        <span className="absolute inset-x-0 bottom-2 text-center text-xs font-medium">
          {stemLabel}
        </span>
      )}
      {current &&
        (fullscreen ? (
          <span className="absolute top-2 left-2 z-10 rounded-md bg-white/90 px-2 py-0.5 text-xs font-semibold text-black">
            {isAudio ? t("historyDialog.currentAudio") : t("historyDialog.main")}
          </span>
        ) : (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-1.5 bg-linear-to-b from-black/55 to-transparent px-2.5 pt-2 pb-4 text-xs text-white">
            <ImageIcon className="size-3.5" />
            {isAudio ? t("historyDialog.currentAudio") : t("historyDialog.currentImage")}
          </div>
        ))}
      <div className="absolute right-1.5 bottom-1.5 z-10 flex gap-0.5 rounded-[10px] bg-neutral-800/85 p-0.5 opacity-0 transition-opacity group-focus-within/tile:opacity-100 group-hover/tile:opacity-100 pointer-coarse:opacity-100">
        <button
          type="button"
          aria-label={t("historyDialog.zoom")}
          title={t("historyDialog.zoom")}
          className={TOOL_BUTTON}
          onClick={stop(onZoom)}
        >
          <ZoomIn className="size-3.5" />
        </button>
        {isImage && (
          <button
            type="button"
            aria-label={t("historyDialog.copyImage")}
            title={t("historyDialog.copyImage")}
            className={TOOL_BUTTON}
            onClick={stop(() => void copyImage())}
          >
            <Copy className="size-3.5" />
          </button>
        )}
        <button
          type="button"
          aria-label={t("historyDialog.download")}
          title={t("historyDialog.download")}
          className={TOOL_BUTTON}
          onClick={stop(
            () =>
              void downloadMedia(
                output.src,
                downloadName(
                  stemLabel ?? t("historyDialog.versionFile", { n: index + 1 }),
                  output.src,
                ),
              ),
          )}
        >
          <Download className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label={t("historyDialog.addToCanvas")}
          title={t("historyDialog.addToCanvas")}
          className={TOOL_BUTTON}
          onClick={stop(onAdd)}
        >
          <ImagePlus className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

/** 还没出结果的占位格：标题是“排队中”“生成中”或“即将完成”，由任务状态决定 */
function PendingTile({ title }: { title: string }) {
  return (
    <div
      aria-label={title}
      className="bg-muted/30 relative grid aspect-square place-items-center overflow-hidden rounded-xl ring-1 ring-white/10"
    >
      <div className="text-muted-foreground flex flex-col items-center gap-1.5 text-xs">
        <Loader2 className="size-5 animate-spin" />
        {title}
      </div>
    </div>
  );
}

/** 生成失败的格：原因 + 积分已退回，不可点；失败任务不进历史，关掉弹窗再开、或下一批开始后就不显示了 */
function FailedTile({ message }: { message: string }) {
  const { t } = useTranslation("canvas");
  return (
    <div
      aria-label={t("historyDialog.failedLabel", { message })}
      className="bg-destructive/8 ring-destructive/40 grid aspect-square place-items-center overflow-hidden rounded-xl p-3 ring-1"
    >
      <div className="flex flex-col items-center gap-1 text-center text-xs">
        <CircleX className="text-destructive size-5" />
        <b className="font-medium">{t("historyDialog.failed")}</b>
        <span className="text-muted-foreground line-clamp-3">{message}</span>
        <span className="text-muted-foreground">{t("historyDialog.refunded")}</span>
      </div>
    </div>
  );
}

/** 方向键在网格里移动焦点 */
function moveFocus(event: React.KeyboardEvent<HTMLElement>) {
  const delta = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  const tiles = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-history-tile]")];
  const at = tiles.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  let next = at + (delta ?? 0);
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    const top = tiles[0].offsetTop;
    const cols = tiles.filter((tile) => tile.offsetTop === top).length || 1;
    next = at + (event.key === "ArrowDown" ? cols : -cols);
  } else if (!delta) return;
  if (tiles[next]) {
    event.preventDefault();
    tiles[next].focus();
  }
}

/**
 * 「历史记录」弹窗（docs/design/多结果归并 §6.3–6.6）：节点右上角徽标打开，网格看这个节点的全部版本。
 * 单击一张就是设为主图（下游读的就是它，⌘Z 可撤销）；放大只看不改；全屏查看是黑底网格；
 * 下载全部、全部添加到画布（每一版拆成一个独立节点）。
 * 挂在画布层，用 store 里的 nodeId 找节点，节点被删时自动关闭。
 */
export function NodeHistoryDialog() {
  const { t } = useTranslation("canvas");
  const nodeId = useNodeHistoryStore((state) => state.nodeId);
  const close = useNodeHistoryStore((state) => state.close);
  const node = useNodesData<CanvasNode>(nodeId ?? "");
  const { updateNodeData, getNode, getNodes, setNodes } = useReactFlow<CanvasNode, CanvasEdge>();
  const history = useCanvasHistoryContext();
  const readOnly = useCanvasReadOnly();

  const [fullscreen, setFullscreen] = useState(false);
  const [zoom, setZoom] = useState<LightboxTarget | null>(null);
  const [confirm, setConfirm] = useState<NodeOutput[] | null>(null);

  const data = nodeId && node ? node.data : null;
  const outputs = useMemo(() => (data ? readOutputs(data) : []), [data]);
  // 最新在前
  const ordered = useMemo(() => [...outputs].reverse(), [outputs]);
  const activeId = data ? activeOutputIdOf(data) : undefined;
  const pending = data
    ? data.pendingTaskIds?.length || (data.status === "running" && outputs.length > 0 ? 1 : 0)
    : 0;
  const open = !!nodeId && !!data;
  const tasks = useTasksStore((state) => state.tasks);
  const now = useNow(open && pending > 0);
  const failed = useMemo(() => (nodeId ? recentFailedTasks(tasks, nodeId) : []), [tasks, nodeId]);

  const handleClose = useCallback(() => {
    setFullscreen(false);
    setZoom(null);
    setConfirm(null);
    close();
  }, [close]);

  const setMain = useCallback(
    (outputId: string) => {
      if (!nodeId || !data) return;
      const verdict = canSetMain(data, outputId);
      if (!verdict.ok) {
        if (verdict.reason) toast(verdict.reason);
        return;
      }
      const video = boundSegmentVideo(nodeId, data);
      if (video) {
        if (readOnly) return;
        const chosenTaskId = outputs.find((o) => o.id === outputId)?.segmentTaskId;
        if (chosenTaskId)
          void updateSegment(video.segmentId, { revision: video.revision, chosenTaskId }).catch(
            (error) => toast.error(dramaErrorMessage(error, t("historyDialog.switchFailed"))),
          );
        return;
      }
      history?.record();
      updateNodeData(nodeId, (current) => {
        const patch = selectOutput(current.data, outputId);
        return patch ? { ...patch, status: "done", error: null } : {};
      });
    },
    [data, history, nodeId, outputs, readOnly, t, updateNodeData],
  );

  const addToCanvas = useCallback(
    (versions: NodeOutput[], confirmed = false) => {
      const source = nodeId ? getNode(nodeId) : undefined;
      if (!source || versions.length === 0) return;
      if (versions.length > ADD_CONFIRM_OVER && !confirmed) {
        setConfirm(versions);
        return;
      }
      history?.record();
      const created = buildVersionNodes(source, getNodes(), versions);
      setNodes((nodes) => [...nodes.map((item) => ({ ...item, selected: false })), ...created]);
      toast.success(t("historyDialog.added", { count: created.length }));
    },
    [getNode, getNodes, history, nodeId, setNodes, t],
  );

  const downloadAll = () => {
    const label = data?.label ?? t("historyDialog.resultFile");
    outputs.forEach((output, index) => {
      void downloadMedia(output.src, downloadName(`${label}-${index + 1}`, output.src));
    });
  };

  /** 剩余任务里还能取消的：已经提交给上游的取消不了 */
  const restIds = data?.pendingTaskIds?.length
    ? data.pendingTaskIds
    : data?.taskId
      ? [data.taskId]
      : [];
  const cancelableIds = cancelableTaskIds(restIds, tasks);
  // 占位格的标题：还没提交给上游的显示“排队中”，和画布节点同一套说法
  const pendingTitles = pendingTileTitles(restIds, tasks, now, pending);

  const cancelRest = () => {
    if (cancelableIds.length) void cancelTasks(cancelableIds);
  };

  const zoomItems = useMemo<PreviewItem[]>(
    () =>
      ordered.flatMap((output) =>
        output.mediaType === "audio"
          ? []
          : [
              {
                id: output.id,
                src: output.src,
                mediaType: output.mediaType,
                label: t("historyDialog.zoomLabel", {
                  name: data?.label ?? t("historyDialog.version"),
                  n: outputs.indexOf(output) + 1,
                }),
              },
            ],
      ),
    [data?.label, ordered, outputs, t],
  );

  const disabledReason = data?.status === "running" ? t("historyDialog.runningHint") : null;

  const grid = (full: boolean) => (
    <div
      onKeyDown={moveFocus}
      className={cn(
        "grid content-start gap-2.5",
        full
          ? "grid-cols-[repeat(auto-fill,minmax(150px,1fr))] overflow-auto px-5 pb-6"
          : "max-h-[min(520px,70svh)] grid-cols-[repeat(auto-fill,minmax(150px,1fr))] overflow-auto px-5.5 pb-5.5",
      )}
    >
      {Array.from({ length: pending }, (_, i) => (
        <PendingTile
          key={`pending-${i}`}
          title={pendingTitles[i] ?? t("historyDialog.generating")}
        />
      ))}
      {!full &&
        failed.map((item) => <FailedTile key={`failed-${item.id}`} message={item.message} />)}
      {ordered.map((output) => (
        <Tile
          key={output.id}
          output={output}
          index={outputs.indexOf(output)}
          current={output.id === activeId && data?.status === "done"}
          fullscreen={full}
          disabledReason={disabledReason}
          onPick={() => setMain(output.id)}
          onZoom={() => setZoom({ id: output.id, origin: null })}
          onAdd={() => addToCanvas([output])}
        />
      ))}
    </div>
  );

  return (
    <>
      <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && handleClose()}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Backdrop className="bg-cover-scrim fixed inset-0 z-50 backdrop-blur-sm transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
          <DialogPrimitive.Popup
            aria-label={t("historyDialog.title")}
            data-slot="node-history-dialog"
            className="bg-card text-foreground fixed top-1/2 left-1/2 z-50 flex max-h-[92svh] w-[min(720px,92vw)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-3xl shadow-2xl outline-none transition-[opacity,scale] duration-[240ms] ease-[cubic-bezier(0.2,0,0,1)] data-ending-style:scale-[0.96] data-ending-style:opacity-0 data-starting-style:scale-[0.96] data-starting-style:opacity-0"
          >
            <div className="flex items-center gap-1 px-5.5 pt-4.5 pb-3">
              <DialogPrimitive.Title className="text-[15px] font-semibold">
                {t("historyDialog.title")}
                <span className="text-muted-foreground ml-1.5 font-normal tabular-nums">
                  {outputs.length}
                </span>
              </DialogPrimitive.Title>
              <span className="flex-1" />
              <button
                type="button"
                onClick={() => setFullscreen(true)}
                className="hover:bg-accent focus-visible:ring-node-ring flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm outline-none focus-visible:ring-2"
              >
                <Maximize2 className="size-4" />
                {t("historyDialog.fullscreen")}
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={t("historyDialog.more")}
                  className="hover:bg-accent focus-visible:ring-node-ring grid size-8 place-items-center rounded-lg outline-none focus-visible:ring-2"
                >
                  <Ellipsis className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-44">
                  <DropdownMenuItem onClick={downloadAll}>
                    <Download /> {t("historyDialog.downloadAll")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => addToCanvas([...outputs])}>
                    <ImagePlus /> {t("historyDialog.addAll")}
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={cancelableIds.length === 0} onClick={cancelRest}>
                    <Ban />{" "}
                    {cancelableIds.length > 0
                      ? t("historyDialog.cancelRestCount", { count: cancelableIds.length })
                      : t("historyDialog.cancelRest")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <span className="bg-border mx-1 h-4.5 w-px" />
              <DialogPrimitive.Close
                aria-label={t("historyDialog.close")}
                className="hover:bg-accent focus-visible:ring-node-ring grid size-8 place-items-center rounded-lg outline-none focus-visible:ring-2"
              >
                <X className="size-4" />
              </DialogPrimitive.Close>
            </div>
            {grid(false)}
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <DialogPrimitive.Root
        open={open && fullscreen}
        onOpenChange={(next) => !next && setFullscreen(false)}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Popup
            aria-label={t("historyDialog.fullscreen")}
            className="fixed inset-0 z-50 flex flex-col bg-black text-white outline-none transition-opacity duration-[240ms] data-ending-style:opacity-0 data-starting-style:opacity-0"
          >
            <DialogPrimitive.Title className="sr-only">
              {t("historyDialog.fullscreen")}
            </DialogPrimitive.Title>
            <div className="flex flex-wrap items-center gap-2.5 p-4">
              <button
                type="button"
                onClick={downloadAll}
                className="flex h-9.5 items-center gap-2 rounded-xl bg-neutral-900 px-3.5 text-sm ring-1 ring-white/12 outline-none hover:bg-neutral-800 focus-visible:ring-2"
              >
                <Download className="size-4" />
                {t("historyDialog.downloadAll")}
              </button>
              <button
                type="button"
                onClick={() => addToCanvas([...outputs])}
                className="flex h-9.5 items-center gap-2 rounded-xl bg-neutral-900 px-3.5 text-sm ring-1 ring-white/12 outline-none hover:bg-neutral-800 focus-visible:ring-2"
              >
                <ImagePlus className="size-4" />
                {t("historyDialog.addAll")}
              </button>
              <span className="flex-1" />
              <DialogPrimitive.Close
                aria-label={t("historyDialog.close")}
                className="grid size-9.5 place-items-center rounded-xl bg-neutral-900 ring-1 ring-white/12 outline-none hover:bg-neutral-800 focus-visible:ring-2"
              >
                <X className="size-5" />
              </DialogPrimitive.Close>
            </div>
            {grid(true)}
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <MediaLightbox
        items={zoomItems}
        target={open ? zoom : null}
        onActiveChange={(id) => setZoom({ id, origin: null })}
        countLabel={t("historyDialog.versionHistory")}
        onClose={() => setZoom(null)}
        renderAction={(item) =>
          item.id === activeId && data?.status === "done" ? (
            <span className="bg-chrome ring-chrome-border flex h-7 items-center rounded-full px-3 ring-1">
              {t("historyDialog.main")}
            </span>
          ) : (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              transition={SPRING}
              disabled={data?.status === "running"}
              onClick={() => setMain(item.id)}
              className="bg-chrome ring-chrome-border text-foreground hover:bg-chrome-hover flex h-7 items-center gap-1.5 rounded-full px-3 ring-1 outline-none disabled:opacity-40"
            >
              <ImageIcon className="size-3.5" />
              {t("historyDialog.setMain")}
            </motion.button>
          )
        }
      />

      <DialogPrimitive.Root
        open={confirm !== null}
        onOpenChange={(next) => !next && setConfirm(null)}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Popup className="bg-card text-foreground fixed top-1/2 left-1/2 z-[60] w-[min(360px,90vw)] -translate-x-1/2 -translate-y-1/2 rounded-2xl p-5 shadow-2xl outline-none">
            <DialogPrimitive.Title className="mb-4 text-sm">
              {t("historyDialog.confirmAdd", { count: confirm?.length ?? 0 })}
            </DialogPrimitive.Title>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirm(null)}
                className="hover:bg-accent h-8 rounded-lg px-3 text-sm ring-1 ring-border"
              >
                {t("historyDialog.cancel")}
              </button>
              <button
                type="button"
                onClick={() => {
                  const list = confirm ?? [];
                  setConfirm(null);
                  addToCanvas(list, true);
                }}
                className="bg-primary text-primary-foreground h-8 rounded-lg px-3 text-sm"
              >
                {t("historyDialog.confirm")}
              </button>
            </div>
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
