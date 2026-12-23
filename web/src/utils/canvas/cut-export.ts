import i18n from "i18next";

import type { AssetDto } from "@/api/asset/type";
import { ANIMATED_EDGE_OPTIONS } from "@/constants/canvas";
import type { CanvasEdge, CanvasNode, CanvasNodeData, FlowNode } from "@/types";
import { planAssetNodes } from "./asset-nodes";
import { nodeFrameSize } from "./node-frame";
import { newNodeLabel } from "./node-label";
import { placeBeside } from "./place-beside";

/** 导出文件同步为剪辑节点的当前视频输出。 */
export function cutOutput({
  assetId,
  src,
  mediaAspect,
}: Pick<CanvasNodeData, "assetId" | "src" | "mediaAspect">) {
  return { assetId, src, mediaAspect, mediaType: "video", status: "done" } as const;
}

/** 成片节点与来源线使用任务编号，刷新重试时不会重复插入。 */
export function placeCutExport(
  source: CanvasNode,
  nodes: FlowNode[],
  asset: AssetDto,
  jobId: string,
): { node: CanvasNode; edge: CanvasEdge; output: ReturnType<typeof cutOutput> } {
  const size = nodeFrameSize(asset.width && asset.height ? asset.width / asset.height : 16 / 9);
  const position = placeBeside({ source, nodes, size });
  const [node] = planAssetNodes([asset], position, [], () => `cut-export-${jobId}`);
  node.data.label = newNodeLabel(
    i18n.t("canvas:cutExport.label", { label: source.data.label }),
    nodes.map((item) => item.data.label),
  );
  return {
    node,
    output: cutOutput(node.data),
    edge: {
      id: `cut-source-${jobId}`,
      source: source.id,
      target: node.id,
      sourceHandle: null,
      targetHandle: null,
      ...ANIMATED_EDGE_OPTIONS,
    },
  };
}
