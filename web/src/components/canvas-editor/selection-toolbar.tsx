import { createContext, useCallback, useContext } from "react";
import {
  NodeToolbar,
  Position,
  ViewportPortal,
  useReactFlow,
  useStore,
  type ReactFlowState,
  type XYPosition,
} from "@xyflow/react";
import { motion } from "motion/react";
import i18n from "i18next";
import {
  ChevronDown,
  Columns3,
  Copy,
  Grid2x2,
  LayoutGrid,
  Rows3,
  ScanFace,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { FILING_BATCH_LIMIT } from "@/api/virtual-human/filing-batch";
import {
  ChromeButton,
  ChromePill,
  ChromeSeparator,
  ChromeTooltip,
} from "@/components/canvas/chrome/chrome";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DURATION, EASE_OUT } from "@/lib/motion";
import type { CanvasEdge, CanvasNode, FlowNode, PendingGroup } from "@/types";
import { arrangeNodes, type ArrangeMode } from "@/utils/canvas/arrange";
import { absolutePosition, isGroupNode, localizePositions } from "@/utils/canvas/group";
import { canvasNodeSize } from "@/utils/canvas/node-frame";
import { useCurrentCanvasId } from "@/utils/canvas/canvas-id";
import { selectionFilingSummary, selectionMediaManifest } from "@/utils/canvas/selection-media";

import { animatePositions } from "./arrange-animation";
import { useCanvasFiling } from "./canvas-filing";
import { MOD } from "./keys";

function selectionFilingAction(summary: ReturnType<typeof selectionFilingSummary>) {
  if (summary.unknown)
    return {
      text: `${i18n.t("canvas:selectionToolbar.unknown")} ${summary.unknown}`,
      label: i18n.t("canvas:selectionToolbar.retryQuery"),
    };
  if (summary.checking)
    return {
      text: i18n.t("canvas:selectionToolbar.checking"),
      label: i18n.t("canvas:selectionToolbar.filingChecking"),
      disabled: true,
    };
  if (summary.unfiled > FILING_BATCH_LIMIT) {
    return {
      text: `${i18n.t("canvas:selectionToolbar.unfiled")} ${summary.unfiled}`,
      label: i18n.t("canvas:selectionToolbar.batchLimit", { limit: FILING_BATCH_LIMIT }),
      disabled: true,
    };
  }
  if (summary.unfiled) {
    return {
      text: `${i18n.t("canvas:selectionToolbar.unfiled")} ${summary.unfiled}`,
      label: i18n.t("canvas:selectionToolbar.batchFile", { count: summary.unfiled }),
      submit: true,
    };
  }
  if (summary.attention) {
    return {
      text: `${i18n.t("canvas:selectionToolbar.attention")} ${summary.attention}`,
      label: i18n.t("canvas:selectionToolbar.handleIssues"),
      filter: "attention" as const,
    };
  }
  if (summary.inProgress) {
    return {
      text: `${i18n.t("canvas:selectionToolbar.inProgress")} ${summary.inProgress}`,
      label: i18n.t("canvas:selectionToolbar.viewProgress"),
      filter: "inProgress" as const,
    };
  }
  if (summary.active) {
    return {
      text: `${i18n.t("canvas:selectionToolbar.active")} ${summary.active}`,
      label: i18n.t("canvas:selectionToolbar.viewFiling"),
      filter: "active" as const,
    };
  }
  return {
    text: summary.generating
      ? `${i18n.t("canvas:selectionToolbar.generating")} ${summary.generating}`
      : `${i18n.t("canvas:selectionToolbar.noResult")} ${summary.noResult}`,
    label: i18n.t("canvas:selectionToolbar.noFilingImage"),
    disabled: true,
  };
}
import { SelectionFanHandle } from "./selection-fan-handle";
import { SelectionDownloadMenu, useSelectionDownload } from "./selection-download";
import { duplicateSelection } from "./use-canvas-shortcuts";

/** 选框比节点外沿多出的留白（画布单位），要包住卡片上方的标题行 */
const FRAME_PADDING = { x: 24, top: 44, bottom: 24 };
/** 是否选中了多个节点：多选时节点不再各自浮出面板，统一由选区工具条接管 */
const MultiSelectContext = createContext(false);
export const MultiSelectProvider = MultiSelectContext.Provider;
export const useMultiSelected = () => useContext(MultiSelectContext);

/** 选中的节点 id；选区里只要有组就返回空串，这时不出多选工具条（组有自己的菜单） */
const selectedKey = (state: ReactFlowState) => {
  const selected = state.nodes.filter((node) => node.selected);
  return selected.some((node) => node.type === "group")
    ? ""
    : selected.map((node) => node.id).join(",");
};

/** 选中节点的包围盒（画布坐标），拼成字符串让选择器只在真的变了时触发重渲染 */
const boundsKey = (state: ReactFlowState) => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const node of state.nodeLookup.values()) {
    if (!node.selected || node.type === "group") continue;
    const { width, height } = canvasNodeSize({
      ...(node.internals.userNode as CanvasNode),
      measured: node.measured,
    });
    const { x, y } = node.internals.positionAbsolute;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + width);
    y1 = Math.max(y1, y + height);
  }
  return Number.isFinite(x0) ? [x0, y0, x1, y1].map(Math.round).join(",") : "";
};

/** 选区的淡色底框：跟着画布缩放，不吃指针；右侧挂着「引用选中节点生成」的把手 */
function SelectionFrame({
  ids,
  onFanOut,
}: {
  ids: string[];
  onFanOut: (screen: XYPosition, group: PendingGroup) => void;
}) {
  const key = useStore(boundsKey);
  if (!key) return null;
  const [x0, y0, x1, y1] = key.split(",").map(Number);
  return (
    <ViewportPortal>
      <motion.div
        data-overview-control
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: DURATION.base, ease: EASE_OUT }}
        className="bg-foreground/[0.035] ring-foreground/15 pointer-events-none absolute rounded-3xl ring-1"
        style={{
          transform: `translate(${x0 - FRAME_PADDING.x}px, ${y0 - FRAME_PADDING.top}px)`,
          width: x1 - x0 + FRAME_PADDING.x * 2,
          height: y1 - y0 + FRAME_PADDING.top + FRAME_PADDING.bottom,
        }}
      />
      <SelectionFanHandle
        ids={ids}
        x={x1 + FRAME_PADDING.x}
        y={(y0 - FRAME_PADDING.top + y1 + FRAME_PADDING.bottom) / 2}
        onFanOut={onFanOut}
      />
    </ViewportPortal>
  );
}

/** 把一个地址存成文件：同源直接下，跨域先取成 blob 再下，都不行就新开标签页 */
async function downloadUrl(url: string, name: string) {
  try {
    const blob = await fetch(url).then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.blob();
    });
    const href = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement("a"), { href, download: name });
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  } catch {
    window.open(url, "_blank", "noopener");
  }
}

const ARRANGE_OPTIONS: { mode: ArrangeMode; label: string; icon: typeof Rows3 }[] = [
  { mode: "row", label: "canvas:selectionToolbar.arrangeRow", icon: Columns3 },
  { mode: "column", label: "canvas:selectionToolbar.arrangeColumn", icon: Rows3 },
  { mode: "grid", label: "canvas:selectionToolbar.arrangeGrid", icon: Grid2x2 },
];

type SelectionToolbarProps = {
  /** 从选框右侧的「+」拉出或点击：交给画布弹种类菜单，引用被选中的节点 */
  onFanOut: (screen: XYPosition, group: PendingGroup) => void;
  /** 把选中的节点打成组 */
  onGroup: () => void;
};

/**
 * 多选时的选区工具条（参考 neoWow）：浮在选区上方，不随缩放变化。
 * 节点数 | 整理布局 | 复制 | 下载 | 删除。
 */
export function SelectionToolbar(props: SelectionToolbarProps) {
  const canvasId = useCurrentCanvasId();
  return <CanvasSelectionToolbar key={canvasId} canvasId={canvasId} {...props} />;
}

function CanvasSelectionToolbar({
  canvasId,
  onFanOut,
  onGroup,
}: SelectionToolbarProps & { canvasId: string | undefined }) {
  const key = useStore(selectedKey);
  const ids = key ? key.split(",") : [];
  const { getNodes, setNodes, setEdges, deleteElements, getEdges } = useReactFlow<
    FlowNode,
    CanvasEdge
  >();
  // 工具条只在多选时才用缩放算偏移；没多选时别订阅，不然每个缩放帧都会重渲染工具条和下载弹窗
  const multiple = ids.length >= 2;
  const zoom = useStore((state) => (multiple ? state.transform[2] : 1));
  const selectedNodes = useStore((state) => state.nodes);
  const manifest = manifestOf(selectedNodes as FlowNode[]);
  const filing = useCanvasFiling();
  const selectedImages = selectedNodes.flatMap((node) =>
    node.selected &&
    node.type === "canvas" &&
    (node.data.kind === "image" || node.data.kind === "character")
      ? [node.data as CanvasNode["data"]]
      : [],
  );
  const filingSummary = selectionFilingSummary(selectedImages, filing?.imageSummaries ?? null);
  const filingAction = selectionFilingAction(filingSummary);
  const filingDescription = [
    [filingSummary.unfiled, i18n.t("canvas:selectionToolbar.unfiled")],
    [filingSummary.active, i18n.t("canvas:selectionToolbar.activeDescription")],
    [filingSummary.attention, i18n.t("canvas:selectionToolbar.attention")],
    [filingSummary.inProgress, i18n.t("canvas:selectionToolbar.inProgress")],
    [filingSummary.generating, i18n.t("canvas:selectionToolbar.generating")],
    [filingSummary.noResult, i18n.t("canvas:selectionToolbar.noResult")],
  ]
    .filter(([count]) => count)
    .map(([count, label]) => `${label} ${count} ${i18n.t("canvas:selectionToolbar.countUnit")}`)
    .join(" · ");
  const filingLabel = [filingAction.label, filingDescription].filter(Boolean).join(" · ");
  const zip = useSelectionDownload(canvasId, () => manifestOf(getNodes()));

  const arrange = useCallback(
    (mode: ArrangeMode) => {
      const all = getNodes();
      const selected = all.filter(
        (node): node is CanvasNode => node.selected === true && !isGroupNode(node),
      );
      // 成员的 position 是相对组的：先换成绝对位置排好，再换回各自的坐标系写回
      const flat = selected.map((node) => ({ ...node, position: absolutePosition(node, all) }));
      const targets = localizePositions(all, arrangeNodes(flat, mode));
      animatePositions({ getNodes, setNodes }, targets);
    },
    [getNodes, setNodes],
  );

  const eachFiles = eachFilesOf(selectedNodes as FlowNode[]);
  const downloadEach = useCallback(() => {
    const files = eachFilesOf(getNodes());
    if (files.length === 0) {
      toast.info(i18n.t("canvas:selectionToolbar.noDownload"));
      return;
    }
    for (const file of files) void downloadUrl(file.url, file.name);
  }, [getNodes]);

  const duplicate = useCallback(
    () => duplicateSelection({ getNodes, getEdges, setNodes, setEdges }),
    [getEdges, getNodes, setEdges, setNodes],
  );

  const remove = useCallback(() => {
    const nodes = getNodes().filter((node) => node.selected);
    const idSet = new Set(nodes.map((node) => node.id));
    const edges = getEdges().filter((edge) => idSet.has(edge.source) || idSet.has(edge.target));
    void deleteElements({ nodes, edges });
    toast(i18n.t("canvas:selectionToolbar.deleted", { count: nodes.length }), {
      description: i18n.t("canvas:selectionToolbar.undo", { shortcut: `${MOD}Z` }),
    });
  }, [deleteElements, getEdges, getNodes]);

  if (ids.length < 2)
    return (
      <>
        {zip.entry}
        {zip.dialog}
      </>
    );

  return (
    <>
      {zip.entry}
      {zip.dialog}
      <SelectionFrame ids={ids} onFanOut={onFanOut} />
      <NodeToolbar
        data-overview-control
        nodeId={ids}
        isVisible
        position={Position.Top}
        offset={FRAME_PADDING.top * zoom + 14}
      >
        <motion.div
          initial={{ opacity: 0, y: 6, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: DURATION.base, ease: EASE_OUT }}
          className="nodrag nopan"
        >
          <ChromePill size="lg" className="gap-0.5">
            <span className="text-muted-foreground px-3 text-sm tabular-nums">
              {i18n.t("canvas:selectionToolbar.nodeCount", { count: ids.length })}
            </span>
            <ChromeSeparator />
            <ChromeTooltip label={i18n.t("canvas:selectionToolbar.group")} shortcut={`${MOD}G`}>
              <ChromeButton
                size="lg"
                aria-label={i18n.t("canvas:selectionToolbar.group")}
                onClick={onGroup}
              >
                <LayoutGrid />
                <span className="text-foreground text-sm">
                  {i18n.t("canvas:selectionToolbar.group")}
                </span>
              </ChromeButton>
            </ChromeTooltip>
            <ChromeSeparator />
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger
                render={
                  <ChromeButton size="lg" aria-label={i18n.t("canvas:selectionToolbar.arrange")} />
                }
              >
                <LayoutGrid />
                <span className="text-foreground text-sm">
                  {i18n.t("canvas:selectionToolbar.arrange")}
                </span>
                <ChevronDown className="size-3.5! opacity-60" />
              </DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="start" sideOffset={10} className="w-40">
                {ARRANGE_OPTIONS.map((option) => (
                  <DropdownMenuItem key={option.mode} onClick={() => arrange(option.mode)}>
                    <option.icon />
                    {i18n.t(option.label)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <ChromeSeparator />
            <ChromeTooltip label={i18n.t("canvas:selectionToolbar.copy")} shortcut={`${MOD}D`}>
              <ChromeButton
                size="lg"
                aria-label={i18n.t("canvas:selectionToolbar.copySelected")}
                onClick={duplicate}
              >
                <Copy />
              </ChromeButton>
            </ChromeTooltip>
            <SelectionDownloadMenu
              zipCount={manifest.files.length}
              eachCount={eachFiles.length}
              onZip={canvasId ? () => void zip.begin() : undefined}
              onEach={downloadEach}
            />
            {filing && selectedImages.length > 0 && (
              <ChromeTooltip label={filingLabel}>
                <ChromeButton
                  size="lg"
                  variant="ghost"
                  className={
                    filingAction.submit
                      ? "bg-foreground text-background hover:bg-foreground/90 font-medium"
                      : undefined
                  }
                  aria-label={filingAction.submit ? filingAction.label : filingLabel}
                  aria-haspopup={filingAction.disabled ? undefined : "dialog"}
                  disabled={filingAction.disabled}
                  title={filingAction.disabled ? filingLabel : undefined}
                  onClick={() => {
                    if (filingAction.submit) filing.start({ ids: filingSummary.assetIds });
                    else filing.show(undefined, filingAction.filter ?? "all");
                  }}
                >
                  <ScanFace />
                  <span className="text-xs tabular-nums">{filingAction.text}</span>
                </ChromeButton>
              </ChromeTooltip>
            )}
            <ChromeTooltip label={i18n.t("canvas:selectionToolbar.delete")} shortcut="⌫">
              <ChromeButton
                size="lg"
                aria-label={i18n.t("canvas:selectionToolbar.deleteSelected")}
                className="hover:text-destructive"
                onClick={remove}
              >
                <Trash2 />
              </ChromeButton>
            </ChromeTooltip>
          </ChromePill>
        </motion.div>
      </NodeToolbar>
    </>
  );
}

/** 逐个下载要存的文件：选中的、有已保存地址的画布节点 */
function eachFilesOf(nodes: FlowNode[]) {
  return nodes.flatMap((node) =>
    node.selected && node.type === "canvas" && node.data.src && !node.data.src.startsWith("blob:")
      ? [{ url: node.data.src, name: node.data.fileName ?? node.data.label }]
      : [],
  );
}

function manifestOf(nodes: FlowNode[]) {
  return selectionMediaManifest(
    nodes.flatMap((node) => (node.selected && node.type === "canvas" ? [node.data] : [])),
  );
}
