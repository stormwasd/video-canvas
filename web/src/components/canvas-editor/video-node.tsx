import { useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  NO_VIDEO_FILING,
  useVideoFiling,
  useVideoRefFiling,
  VideoFiling,
  type VideoFilingState,
} from "./video-filing";
import { ChevronDown } from "lucide-react";
import { Position, useReactFlow } from "@xyflow/react";
import { toast } from "sonner";

import {
  NodeCard,
  NodePromptInput,
  NodeVideoBody,
  VideoParamPanel,
  type IncomingConnection,
  type NodeCardHandle,
} from "@/components/canvas";
import { useHandleRemeasure } from "@/components/canvas/hooks/use-handle-remeasure";
import { PANEL_CHIP_CLASS, type SecondarySubmit } from "@/components/canvas/node-prompt-input";
import { OpTabs } from "@/components/canvas/op-tabs";
import { PresetPicker } from "@/components/canvas/preset-picker";
import { cn } from "@/lib/utils";
import { RefStrip } from "@/components/canvas/ref-strip";
import { FrameStage } from "@/components/canvas/frame-stage";
import { TrimStage } from "@/components/canvas/trim-stage";
import type { AssetDto } from "@/api/asset/type";
import type { GenerationOp } from "@/api/model/type";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NODE_META } from "@/constants/canvas";
import type { PresetKind } from "@/constants/presets";
import type { TaskNodeModel } from "@/hooks/use-task-node";
import { useDoodleStore } from "@/store/doodle";
import { useGridSplitStore } from "@/store/grid-split";
import { useOutpaintStore } from "@/store/outpaint";
import { useFramePickStore } from "@/store/frame-pick";
import { useTrimStore } from "@/store/trim";
import { useTaskGeneration } from "@/hooks/use-task-generation";
import { useMediaAspect } from "@/hooks/use-media-aspect";
import { useTaskNode } from "@/hooks/use-task-node";
import { useFillUploadActions } from "@/hooks/use-fill-upload";
import type { CanvasNode, CanvasNodeData, NodeKind } from "@/types";
import { canFillNode } from "@/utils/canvas/fill-upload";
import { canLinkFrom } from "@/utils/canvas/link-rule";
import { shouldRecordAspect } from "@/utils/canvas/media-aspect";
import { nodeFrameSize, resolveNodeAspect, sharedParamAspect } from "@/utils/canvas/node-frame";
import { outpaintRunner } from "@/utils/canvas/outpaint-run";
import { isUploadFailed, isUploading } from "@/utils/canvas/upload-state";
import { uploadRunner } from "@/utils/canvas/upload-runner";
import {
  OP_LABEL,
  PORTS_OF_KIND,
  REF_KEYS,
  acceptableRefKinds,
  manualRefs,
  opDisabledHint,
  opToAcceptSource,
  openParams,
  paramSummary,
  refKindsOf,
  videoReferencePrompt,
} from "@/utils/tasks/capabilities";
import type { VideoNodeView } from "@/utils/tasks/node-view";

import { VersionBadge } from "@/components/canvas/version-badge";
import { showVersionBadge } from "@/utils/canvas/versions";
import { useSharedCanvas } from "@/utils/canvas/read-only";
import { useCurrentCanvasId } from "@/utils/canvas/canvas-id";
import { useCanvasGeneration } from "@/hooks/canvas-generation-adapter";
import { segmentVideoPreview } from "@/utils/drama/segment-video";
import { deriveVideoNodeView } from "@/utils/tasks/node-view";

import { useRegisterNodeActions } from "./node-actions";
import { useNodeExtensions } from "./extensions";
import { ImageFilingBadge } from "./image-filing-badge";
import { NodeFillActions } from "./node-fill-actions";
import { PROMPT_DIALOG_PANEL_CLASS, PromptEditDialog } from "./prompt-edit-dialog";
import { NodeOverlays, NodeOverlaysPresence } from "./node-overlays";
import { useDragSelected } from "./overlay-gate";
import { useMultiSelected } from "./selection-toolbar";
import { SharedDetailsButton } from "./shared-node-details";

/** 走「提交任务 -> 轮询 / 推送 -> 回填」流程的媒体节点种类 */
export type MediaTaskKind = "image" | "video" | "audio";

/** 各种节点在面板底栏能用的预设（设计稿 6.13）：图片是风格和模板，视频是运镜，音频没有 */
const PRESET_KINDS_OF: Partial<Record<NodeKind, readonly PresetKind[]>> = {
  image: ["style", "tpl"],
  video: ["motion"],
};

/** 换模型会丢参数时的确认框；挂在 Portal 里，事件别冒泡回节点 */
function SwitchModelDialog({ vm }: { vm: TaskNodeModel }) {
  const pending = vm.pendingSwitch;
  return (
    <Dialog open={!!pending} onOpenChange={(open) => !open && vm.cancelSwitch()}>
      <DialogContent
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle>切换模型</DialogTitle>
          <DialogDescription>
            新模型没有这些参数，切换后会被丢弃：
            {pending?.droppedLabels.join("、")}。
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={vm.cancelSwitch}>
            取消
          </Button>
          <Button onClick={vm.confirmSwitch}>继续切换</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** 撤销恢复出来的上传中节点没有对应的上传任务，只能当作中断了 */
const INTERRUPTED_VIEW: VideoNodeView = {
  phase: "failed",
  message: "上传已中断，请删除后重新上传",
  refunded: false,
  taskRef: null,
};

/** 节点标题行右侧的状态：上传中、生成中带进度，失败标红；uploadFailed 表示失败的是上传 */
export function NodeStatusLabel({
  view,
  uploadFailed,
}: {
  view: Pick<VideoNodeView, "phase"> & { progress?: number | null };
  uploadFailed?: boolean;
}) {
  switch (view.phase) {
    case "uploading":
      return (
        <span className="text-status-running font-mono tabular-nums">
          上传中{typeof view.progress === "number" ? ` ${view.progress}%` : ""}
        </span>
      );
    case "queued":
      return <span className="text-muted-foreground">排队中</span>;
    case "running":
      return (
        <span className="text-status-running font-mono tabular-nums">
          生成中{typeof view.progress === "number" ? ` ${view.progress}%` : ""}
        </span>
      );
    case "finalizing":
      return <span className="text-status-running">即将完成</span>;
    case "failed":
      return <span className="text-destructive">{uploadFailed ? "上传失败" : "生成失败"}</span>;
    default:
      return null;
  }
}

/**
 * 节点下方的生成面板（设计稿 6.4、6.7）：生成方式 Tabs、引用条、提示词（可 @ 素材）、
 * 底栏的模型 / 参数摘要 / 积分 + 发送。四种生成节点共用，kind 决定占位提示与图标。
 */
export function TaskPromptPanel({
  vm,
  data,
  kind,
  nodeId,
  width,
  className,
  secondarySubmit,
  filing = NO_VIDEO_FILING,
}: {
  vm: TaskNodeModel;
  data: CanvasNodeData;
  kind: NodeKind;
  nodeId: string;
  width: number;
  /** 面板外层的附加样式（放进弹框时去掉浮层自己的底和阴影） */
  className?: string;
  /** 发送键旁边的第二种生成（角色卡的「生成（含音色）」） */
  secondarySubmit?: SecondarySubmit;
  /** 视频参考图的备案检查结果，由节点持有（标题行徽标也要用）；没有就当没开启 */
  filing?: VideoFilingState;
}) {
  const { t } = useTranslation(["canvas", "generation"]);
  const { promptEditing } = useNodeExtensions();
  const canvasId = useCurrentCanvasId();
  const generation = useCanvasGeneration();
  const filedReferences = data.filedImageRefs ?? [];
  const refFiling = useVideoRefFiling(vm, filing, filedReferences, kind === "video");
  const meta = NODE_META.get(kind);
  // 连着图片 / 视频 / 音频节点，或手动加过参考素材，就算有参考素材（文本不算）
  const hasRefs =
    vm.refItems.some((item) => PORTS_OF_KIND[item.kind].some((port) => port !== "text")) ||
    REF_KEYS.some((ref) => manualRefs(vm.params, ref.key).length > 0);
  const { modelsStatus, reloadModels } = vm;

  // 上次清单没拉下来的话，选中节点时顺手再试一次
  useEffect(() => {
    if (modelsStatus === "error") void reloadModels();
  }, [modelsStatus, reloadModels]);

  const modelLabel = vm.offline
    ? t("generation:taskNode.blocked.offline")
    : modelsStatus === "error"
      ? t("generation:taskNode.blocked.modelsFailed")
      : modelsStatus === "ready" && !vm.model
        ? t("generation:taskNode.blocked.noModel")
        : undefined;

  const notice = vm.submitError
    ? { tone: "error" as const, text: vm.submitError }
    : vm.offline
      ? { tone: "error" as const, text: t("generation:taskNode.blocked.offline") }
      : !generation.canGenerate
        ? { tone: "info" as const, text: t("mediaNode.noPermission") }
        : null;

  const locked = vm.running || vm.submitting;
  const ops = vm.caps?.ops ?? [];
  const params = openParams(vm.caps);
  const videoRefKinds = kind === "video" ? refKindsOf(vm.caps, vm.op) : [];
  const referencePrompt =
    kind === "video"
      ? videoReferencePrompt(
          vm.caps,
          vm.op,
          REF_KEYS.some(
            ({ key, kind: refKind }) =>
              videoRefKinds.includes(refKind) &&
              (manualRefs(vm.params, key).length > 0 ||
                vm.bindings[key].some((item) => item.assetId)),
          ),
        )
      : undefined;

  // 音色库放在引用条的「+」里：模型只要支持参考音频就能选；当前方式不收音频时自动切到全能参考。
  const supportsVoice = !!vm.caps && acceptableRefKinds(vm.caps).includes("audio");
  const voiceOp =
    supportsVoice && !refKindsOf(vm.caps, vm.op).includes("audio")
      ? opToAcceptSource(vm.caps, vm.op, "audio")
      : vm.op;
  const officialVoice = supportsVoice
    ? {
        disabled: locked,
        onPick: (asset: AssetDto) => {
          if (voiceOp && voiceOp !== vm.op) vm.setOp(voiceOp);
          vm.addRef("audios", asset.id, {
            url: asset.url,
            fileName: asset.fileName ?? "音色",
            mediaType: asset.kind,
          });
        },
      }
    : undefined;

  const panelProps = vm.caps && {
    caps: vm.caps,
    op: vm.refOp,
    params: vm.params,
    paramAssets: data.paramAssets,
    bindings: vm.bindings,
    errors: vm.errors,
    showErrors: true,
    disabled: locked,
    onChange: vm.setParam,
    onAddRef: vm.addRef,
    onRemoveRef: vm.removeRef,
    listAssets: vm.listAssets,
  };

  return (
    <>
      <NodePromptInput
        width={width}
        className={className}
        value={typeof vm.params.prompt === "string" ? vm.params.prompt : ""}
        onValueChange={vm.setPrompt}
        presenceNode={promptEditing && canvasId ? { canvasId, nodeId } : undefined}
        beginComposition={(value) => promptEditing?.begin(nodeId, value)}
        models={vm.modelOptions}
        modelId={vm.modelKey ?? ""}
        onModelChange={vm.setModel}
        modelLabel={modelLabel}
        modelInvalid={vm.offline || modelsStatus === "error"}
        credits={vm.price?.total}
        creditsIsMax={vm.price?.isMax}
        creditsDetail={vm.price?.detail}
        availableCredits={vm.availableCredits}
        running={vm.running}
        submitting={vm.submitting}
        onSubmit={() => void vm.submit()}
        secondarySubmit={secondarySubmit}
        canSubmit={!vm.blockedReason && !filing.reason}
        hint={vm.blockedReason ?? filing.reason ?? t("mediaNode.generate")}
        placeholder={
          vm.promptBinding
            ? t("mediaNode.upstreamPrompt", { name: vm.promptBinding.sourceLabel })
            : t("mediaNode.promptMention", {
                prompt: meta?.placeholder ?? t("mediaNode.promptFallback"),
              })
        }
        mention={vm.mention}
        promptMaxLength={vm.caps?.prompt?.max_length}
        notice={notice}
        header={
          ops.length > 1 && !vm.autoOp ? (
            <OpTabs
              id={nodeId}
              value={vm.op}
              options={ops.map((op) => ({
                value: op,
                label: OP_LABEL[op],
                disabledHint:
                  kind === "video" && (op === "i2v" || op === "omni")
                    ? undefined
                    : opDisabledHint(vm.caps, op, hasRefs),
              }))}
              onValueChange={(op: GenerationOp) => vm.setOp(op)}
              disabled={locked}
            />
          ) : null
        }
        toolbarExtra={
          <>
            {panelProps && params.length > 0 && (
              <Popover>
                <PopoverTrigger
                  className={cn(PANEL_CHIP_CLASS, "shrink-0")}
                  aria-label={t("generation:parameterPanel.trigger")}
                >
                  <span className="min-w-0 truncate">
                    {paramSummary(vm.caps, vm.params) || t("generation:parameterPanel.settings")}
                  </span>
                  <ChevronDown className="opacity-50" />
                </PopoverTrigger>
                <PopoverContent
                  side="top"
                  align="start"
                  sideOffset={10}
                  className="nodrag nowheel w-80 rounded-xl p-3"
                >
                  <VideoParamPanel {...panelProps} section="params" />
                </PopoverContent>
              </Popover>
            )}
            {PRESET_KINDS_OF[kind] && (
              <PresetPicker kinds={PRESET_KINDS_OF[kind]} disabled={locked} />
            )}
          </>
        }
      >
        <RefStrip
          items={vm.refItems}
          manual={vm.manualRefItems}
          candidates={() =>
            vm.mention
              .list()
              .canvas.filter(
                (source) =>
                  !referencePrompt ||
                  PORTS_OF_KIND[source.kind].some(
                    (port) => port !== "text" && videoRefKinds.includes(port),
                  ),
              )
          }
          onLink={(source) => vm.linkSource(source)}
          onUnlink={vm.unlink}
          uploadKinds={vm.uploadKinds}
          onUpload={vm.addRef}
          officialVoice={officialVoice}
          onRemoveManual={vm.removeRef}
          errors={REF_KEYS.flatMap((ref) => (vm.errors[ref.key] ? [vm.errors[ref.key]] : []))}
          notices={vm.bindings.notices}
          referencePrompt={referencePrompt}
          humanPicker={
            kind === "video" && filing.check?.supported
              ? {
                  channel: filing.check.channel,
                  onConfirm: (assets) => {
                    const asset = assets[0];
                    if (!asset) return;
                    if (vm.op !== "omni" && vm.caps?.ops?.includes("omni")) vm.setOp("omni");
                    vm.addRef(
                      "images",
                      asset.id,
                      {
                        url: asset.url,
                        fileName: asset.fileName ?? "真人图片",
                        mediaType: "image",
                      },
                      true,
                    );
                  },
                }
              : undefined
          }
          filingItems={refFiling}
          disabled={locked}
        />
      </NodePromptInput>
      <SwitchModelDialog vm={vm} />
    </>
  );
}

/**
 * 媒体生成节点（图片、视频、音频共用）：正文按任务状态（排队 / 生成中 / 转存中 / 成功 / 失败）渲染，
 * 模型清单、输入口与参数由后端下发的模型能力 capabilities 决定（提示词口 + 当前生成方式能接收的素材口），
 * 选中时上方浮出生成历史、下方浮出生成面板。种类在节点整个生命周期里不变，hook 集合不会切换。
 */
function MediaTaskNode({
  id,
  data,
  selected,
  kind,
}: {
  id: string;
  data: CanvasNodeData;
  selected?: boolean;
  kind: MediaTaskKind;
}) {
  const { t } = useTranslation("canvas");
  const { getNode, updateNodeData } = useReactFlow<CanvasNode>();
  const generation = useTaskGeneration(id, kind);
  const vm = useTaskNode(id, data, kind, generation);
  // 参考图备案检查：只在选中的视频节点上跑，免得画布上每个视频节点都发请求；
  // 结果给标题行徽标和下方生成面板共用
  const filing = useVideoFiling(
    kind === "video" && selected ? vm.modelKey : undefined,
    vm.filingImages,
    data.filedImageRefs ?? [],
  );
  const meta = NODE_META.get(kind);
  const PlaceholderIcon = meta?.placeholderIcon;
  const KindIcon = meta?.icon;
  // 把「提交生成」登记出去：编辑器之外的页面（短剧资产列表的批量生成）靠它触发
  useRegisterNodeActions(id, {
    blockedReason: () => vm.blockedReason,
    submit: () => vm.submit(),
    setModel: vm.applyModel,
  });

  // 输入口随所选模型的 schema 增减；xyflow 只在节点挂载时量一次连接点，
  // 之后口变了必须通知它重新测量，否则连到新口上的线会因为「找不到 handle」被藏起来
  const handleSignature = vm.handles
    .map((handle) => `${handle.type}:${handle.id ?? ""}:${handle.top ?? ""}`)
    .join("|");
  useHandleRemeasure(id, handleSignature);

  const canAcceptConnection = useCallback(
    ({ nodeId, handleType }: IncomingConnection) => {
      const from = getNode(nodeId);
      return !!from && canLinkFrom(from.data, handleType, data);
    },
    [data, getNode],
  );

  // 上传中的节点只有 running 状态，没有上传任务在跑时（撤销恢复的空壳）按中断处理
  const uploading = isUploading(data);
  const interrupted = uploading && !uploadRunner.isActive(id);
  const view = interrupted ? INTERRUPTED_VIEW : vm.view;
  // 框的画幅：成片出来后以成片实际的宽高比为准，出来之前（含生成中、失败）跟着参数面板选的比例
  const mediaType = data.mediaType ?? kind;
  const measuredAspect = useMediaAspect(view.phase === "done" ? view.src : null, mediaType);
  // 量到成片画幅后记进节点：下次打开、刷新时占位就直接是对的比例
  useEffect(() => {
    if (measuredAspect !== null && shouldRecordAspect(data.mediaAspect, measuredAspect)) {
      updateNodeData(id, { mediaAspect: measuredAspect });
    }
  }, [data.mediaAspect, id, measuredAspect, updateNodeData]);
  const aspect = resolveNodeAspect({
    measured: measuredAspect,
    declared: data.mediaAspect,
    selected: vm.paramFrameAspect,
    mediaType,
  });
  const uploadFailed = interrupted || isUploadFailed(data);
  const retryable = view.phase === "failed";
  /** 扩图的合成图还没传上去（读图 / 合成 / 上传阶段失败）：重试是从合成重来，不是重新提交任务 */
  const outpaintBeforeUpload = !!data.outpaintFrom && manualRefs(vm.params, "images").length === 0;
  const generationAdapter = useCanvasGeneration();
  const retryOutpaint = useCallback(async () => {
    if (!generationAdapter.canGenerate) return;
    const started = await outpaintRunner.retry(
      id,
      (nodeId, update) => updateNodeData(nodeId, (node) => update(node.data)),
      generationAdapter,
    );
    if (!started) toast("扩图的重试材料已经失效，请回到原图重新扩图");
  }, [generationAdapter, id, updateNodeData]);
  /** 上传失败的重试是用留着的文件重新传，不是重新提交生成任务；文件没了（刷新后）就没有重试 */
  const retry = uploadFailed
    ? uploadRunner.canRetry(id)
      ? () => void uploadRunner.retry(id, (nodeId, patch) => updateNodeData(nodeId, patch))
      : undefined
    : outpaintBeforeUpload
      ? () => void retryOutpaint()
      : () => void vm.submit();
  const multiSelected = useMultiSelected();
  const dragSelected = useDragSelected(id);

  // 取消选中或变成多选时退出扩图模式（只在这里退，不靠卸载：开发环境的严格模式会让卸载清理多跑一次）
  // 宫格切分、涂鸦也一样：取消选中、点画布别处、多选都退出，未保存的内容直接丢弃
  const leaveOutpaint = useOutpaintStore((state) => state.leave);
  const leaveGridSplit = useGridSplitStore((state) => state.leave);
  const leaveDoodle = useDoodleStore((state) => state.leave);
  useEffect(() => {
    if (!selected || multiSelected) {
      leaveOutpaint(id);
      leaveGridSplit(id);
      leaveDoodle(id);
    }
  }, [id, leaveDoodle, leaveGridSplit, leaveOutpaint, multiSelected, selected]);

  // 取消选中或变成多选时退出修剪模式；编码中不退（leave 会拒绝），编码继续，选回来能接上进度
  const leaveTrim = useTrimStore((state) => state.leave);
  const trimming = useTrimStore((state) => state.nodeId === id);
  const trimEncoding = useTrimStore((state) => state.nodeId === id && state.phase === "encoding");
  const trimProgress = useTrimStore((state) => state.progress);
  useEffect(() => {
    if (!selected || multiSelected) leaveTrim(id);
  }, [id, leaveTrim, multiSelected, selected]);

  // 取消选中或变成多选时退出选帧模式，暂存的帧一并丢弃
  const leaveFramePick = useFramePickStore((state) => state.leave);
  const framePicking = useFramePickStore((state) => state.nodeId === id);
  useEffect(() => {
    if (!selected || multiSelected) leaveFramePick(id);
  }, [id, leaveFramePick, multiSelected, selected]);

  const badge = showVersionBadge(data);
  const frame = nodeFrameSize(aspect);
  // 空节点占位里给「上传」「素材库」，放进去后变成上传素材
  const fillActions = useFillUploadActions();
  const fillable = !!fillActions && canFillNode(data);

  return (
    <>
      <NodeCard
        title={data.label}
        onRename={(label) => updateNodeData(id, { label })}
        icon={KindIcon ? <KindIcon /> : undefined}
        titleSuffix={
          kind === "image" && view.phase === "done" && data.assetId ? (
            <ImageFilingBadge
              nodeId={id}
              assetId={data.assetId}
              shortSide={Math.min(frame.width, frame.height)}
            />
          ) : kind === "video" && selected ? (
            <VideoFiling vm={vm} filing={filing} disabled={vm.running || vm.submitting} />
          ) : undefined
        }
        status={
          trimEncoding ? (
            <span className="text-status-running font-mono tabular-nums">
              编码中 {trimProgress}%
            </span>
          ) : (
            <NodeStatusLabel view={view} uploadFailed={uploadFailed} />
          )
        }
        handles={vm.handles}
        canAcceptConnection={canAcceptConnection}
        width={frame.width}
        corner={badge ? <VersionBadge nodeId={id} badge={badge} /> : undefined}
      >
        {trimming && view.phase === "done" ? (
          <TrimStage src={view.src} aspect={aspect} />
        ) : framePicking && view.phase === "done" ? (
          <FrameStage src={view.src} aspect={aspect} />
        ) : (
          <NodeVideoBody
            view={view}
            aspect={aspect}
            placeholder={t(`mediaNode.empty.${kind}`)}
            mediaType={mediaType}
            placeholderIcon={PlaceholderIcon ? <PlaceholderIcon className="size-10" /> : undefined}
            placeholderActions={
              fillable ? <NodeFillActions id={id} actions={fillActions} /> : undefined
            }
            // 扩图在合成 / 上传的阶段还没有任务，没有可取消的东西（设计稿 6.17：本期不做）
            onCancel={!outpaintRunner.isActive(id) ? vm.cancel : undefined}
            cancelling={vm.cancelling}
            onRetry={retryable ? retry : undefined}
            retryDisabled={!uploadFailed && !outpaintBeforeUpload && !!vm.blockedReason}
            retryHint={(!uploadFailed && !outpaintBeforeUpload && vm.blockedReason) || undefined}
            active={!!selected}
          />
        )}
      </NodeCard>
      <NodeOverlaysPresence multiSelected={multiSelected}>
        {selected && !dragSelected && !uploading && !uploadFailed && (
          <NodeOverlays key="overlays" id={id} data={data}>
            {(width) => (
              <TaskPromptPanel
                vm={vm}
                data={data}
                kind={kind}
                nodeId={id}
                width={width}
                filing={filing}
              />
            )}
          </NodeOverlays>
        )}
      </NodeOverlaysPresence>
      {!uploading && !uploadFailed && (
        <PromptEditDialog id={id} title={data.label}>
          {(width) => (
            <TaskPromptPanel
              vm={vm}
              data={data}
              kind={kind}
              nodeId={id}
              width={width}
              className={PROMPT_DIALOG_PANEL_CLASS}
              filing={filing}
            />
          )}
        </PromptEditDialog>
      )}
    </>
  );
}

type MediaNodeProps = { id: string; data: CanvasNodeData; selected?: boolean };

/** 图片节点 */
const MEDIA_HANDLES: NodeCardHandle[] = [
  { type: "target", position: Position.Left },
  { type: "source", position: Position.Right },
];

function SharedMediaTaskNode({ id, data, kind }: MediaNodeProps & { kind: MediaTaskKind }) {
  const meta = NODE_META.get(kind);
  const { t } = useTranslation("canvas");
  const Icon = meta?.icon;
  const Placeholder = meta?.placeholderIcon;
  const mediaType = data.mediaType ?? kind;
  const view = deriveVideoNodeView(segmentVideoPreview(id, data), undefined, 0);
  const measured = useMediaAspect(view.phase === "done" ? view.src : null, mediaType);
  const aspect = resolveNodeAspect({
    mediaType,
    measured,
    declared: data.mediaAspect,
    selected: sharedParamAspect(data),
  });
  const hasDetails =
    data.prompt ||
    data.params?.prompt ||
    data.outputs?.length ||
    Object.keys(data.paramAssets ?? {}).length;
  return (
    <NodeCard
      title={data.label}
      icon={Icon ? <Icon /> : undefined}
      status={hasDetails ? <SharedDetailsButton data={data} /> : <NodeStatusLabel view={view} />}
      handles={MEDIA_HANDLES}
      width={nodeFrameSize(aspect).width}
    >
      <NodeVideoBody
        view={view}
        aspect={aspect}
        mediaType={mediaType}
        placeholder={t(`mediaNode.sharedEmpty.${kind}`)}
        placeholderIcon={Placeholder ? <Placeholder className="size-10" /> : undefined}
      />
    </NodeCard>
  );
}

function MediaNode(props: MediaNodeProps & { kind: MediaTaskKind }) {
  const shared = useSharedCanvas();
  return shared ? <SharedMediaTaskNode {...props} /> : <MediaTaskNode {...props} />;
}

export const ImageCanvasNode = (props: MediaNodeProps) => <MediaNode {...props} kind="image" />;
/** 视频节点 */
export const VideoCanvasNode = (props: MediaNodeProps) => <MediaNode {...props} kind="video" />;
/** 音频节点 */
export const AudioCanvasNode = (props: MediaNodeProps) => <MediaNode {...props} kind="audio" />;
