import assert from "node:assert/strict";
import { spyOn } from "bun:test";
import { useEffect } from "react";
import { MemoryRouter } from "react-router";
import { ReactFlowProvider, useStoreApi } from "@xyflow/react";

import type { CanvasDetailDto } from "@/api/canvas/type";
import type { FlowNode } from "@/types";
import { installStaticMotionDom } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

/** 在独立进程检查个人画布的视口裁剪，隔离其它 DOM 测试留下的全局监听。 */
export async function verifyPersonalCulling() {
  const dom = await installStaticMotionDom();
  const get = spyOn(service, "get").mockResolvedValue([]);
  const { Flow } = await import("@/pages/canvas/flow");
  const canvas: CanvasDetailDto = {
    id: "personal-culling",
    title: "个人大画布",
    description: null,
    version: 1,
    graph: {
      nodes: Array.from({ length: 200 }, (_, index) => ({
        id: `node-${index}`,
        type: "canvas",
        position: { x: index * 1000, y: 0 },
        width: 300,
        height: 180,
        handles: [],
        data: { kind: "script", label: `节点 ${index}` },
      })),
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    },
    createdAt: "",
    updatedAt: "",
  };
  let flowStore!: ReturnType<typeof useStoreApi<FlowNode>>;
  function Probe() {
    const store = useStoreApi<FlowNode>();
    useEffect(() => {
      flowStore = store;
    }, [store]);
    return null;
  }
  const view = await dom.mount(
    <MemoryRouter initialEntries={["/canvas/personal-culling"]}>
      <ReactFlowProvider>
        <Flow canvas={canvas} recovery={null} onConflict={() => {}} />
        <Probe />
      </ReactFlowProvider>
    </MemoryRouter>,
  );
  try {
    const rendered = () =>
      Array.from(
        view.container.querySelectorAll<HTMLElement>(".react-flow__node"),
        (node) => node.dataset.id,
      );
    await dom.act(async () =>
      flowStore.setState({ width: 520, height: 320, transform: [0, 0, 1] }),
    );
    assert.deepEqual(rendered(), ["node-0"]);
    assert.equal(flowStore.getState().nodes.length, 200);
    await dom.act(async () => flowStore.setState({ transform: [-1000, 0, 1] }));
    assert.deepEqual(rendered(), ["node-1"]);
  } finally {
    await view.unmount();
    get.mockRestore();
    dom.restore();
  }
}
