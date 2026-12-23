import type { CanvasNode, Graph } from "../types.ts";

/** 与画布 nodeFrame 保持一致，音频为方形，已生成素材优先使用实测画幅。 */
function nodeWidth(node: CanvasNode): number {
  if (node.type === "group")
    return typeof node.width === "number" && Number.isFinite(node.width)
      ? Math.max(200, node.width)
      : 200;
  const data = node.data;
  if (data?.kind === "audio") return 324;
  const media = data?.mediaAspect;
  if (typeof media === "number" && media > 0 && Number.isFinite(324 * media))
    return Math.max(324, Math.round(324 * media));
  const params = data?.params;
  if (params && typeof params === "object") {
    for (const key of ["aspect_ratio", "ratio"]) {
      const value = (params as Record<string, unknown>)[key];
      if (typeof value !== "string") continue;
      const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(value);
      if (!match) continue;
      const ratio = Number(match[1]) / Number(match[2]);
      if (ratio > 0 && Number.isFinite(324 * ratio)) return Math.max(324, Math.round(324 * ratio));
    }
  }
  return 576;
}

/** 从当前协作快照计算顶层内容的右边界。组内成员保存相对坐标，由组框代表。 */
export function nextFreePosition(graph: Graph) {
  let right = -Infinity,
    top = Infinity;
  for (const node of graph.nodes ?? []) {
    if (!node || node.parentId) continue;
    const { x = 0, y = 0 } = node.position ?? {};
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    right = Math.max(right, x + nodeWidth(node));
    top = Math.min(top, y);
  }
  return right === -Infinity ? { x: 0, y: 0 } : { x: right + 120, y: top };
}
