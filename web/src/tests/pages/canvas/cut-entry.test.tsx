import { expect, test } from "bun:test";
import { useEffect, useState } from "react";
import i18n from "i18next";
import { installDom } from "@/tests/helpers/dom";
import type { CanvasNode } from "@/types";
import { CanvasReadOnlyProvider } from "@/utils/canvas/read-only";

async function installTimelineDom() {
  const dom = await installDom();
  const previousRect = Object.getOwnPropertyDescriptor(globalThis, "DOMRect");
  Object.defineProperty(globalThis, "DOMRect", { value: dom.win.DOMRect, configurable: true });
  dom.win.HTMLMediaElement.prototype.pause = () => {};
  dom.win.HTMLMediaElement.prototype.load = () => {};
  return {
    ...dom,
    restore() {
      if (previousRect) Object.defineProperty(globalThis, "DOMRect", previousRect);
      else Reflect.deleteProperty(globalThis, "DOMRect");
      dom.restore();
    },
  };
}

test("纯音频草稿从节点直接进入时间线，返回后显示原时长", async () => {
  const dom = await installTimelineDom();
  try {
    const { ReactFlowProvider } = await import("@xyflow/react");
    const { CutEditorProvider } = await import("@/components/canvas-editor/cut-editor");
    const { CutCanvasNode } = await import("@/components/canvas-editor/cut-node");
    const { emptyTimeline, textClip } = await import("@/components/timeline-editor/model");
    const timeline = emptyTimeline();
    timeline.tracks[3].clips = [{ ...textClip(0), type: "audio", outMs: 18000, text: null }];
    const data = { kind: "cut", label: "声音剪辑", timeline } as const;
    let showCard: (visible: boolean) => void = () => {};
    function Scene() {
      const [visible, setVisible] = useState(true);
      useEffect(() => {
        showCard = setVisible;
      }, []);
      return visible ? <CutCanvasNode id="cut1" data={data} /> : null;
    }
    const view = await dom.mount(
      <ReactFlowProvider
        initialNodes={[{ id: "cut1", type: "canvas", position: { x: 0, y: 0 }, data }]}
      >
        <CanvasReadOnlyProvider value>
          <CutEditorProvider>
            <Scene />
          </CutEditorProvider>
        </CanvasReadOnlyProvider>
      </ReactFlowProvider>,
    );
    try {
      expect(view.container.textContent).toContain("纯音频");
      expect(view.container.textContent).toContain("1 个片段 · 00:18");
      const enter = view.container.querySelector("button");
      expect(enter?.textContent).toBe("进入剪辑台");
      expect(enter?.querySelector("svg")).toBeNull();
      await dom.act(async () => {
        await i18n.changeLanguage("en-US");
      });
      expect(view.container.textContent).toContain("Audio only");
      expect(view.container.textContent).toContain("1 clip · 00:18");
      expect(enter?.textContent).toBe("Open editor");
      await dom.act(async () => {
        await i18n.changeLanguage("zh-CN");
      });
      await dom.click(enter);
      const body = dom.win.document.body;
      const deadline = Date.now() + 3000;
      while (!body.textContent.includes("已连接素材") && Date.now() < deadline) await dom.flush(25);
      expect(body.querySelector("[data-cut-editor]")?.textContent).toContain("已连接素材");
      await dom.act(async () => showCard(false));
      expect(view.container.textContent).not.toContain("进入剪辑台");
      expect(body.querySelector("[data-cut-editor]")?.textContent).toContain("已连接素材");
      await dom.click(
        [...body.querySelectorAll("button")].find((b) => b.textContent === "返回画布"),
      );
      const closeDeadline = Date.now() + 3000;
      while (body.querySelector("[data-cut-editor]") && Date.now() < closeDeadline)
        await dom.flush(25);
      expect(body.querySelector("[data-cut-editor]")).toBeNull();
      await dom.act(async () => showCard(true));
      expect(view.container.textContent).toContain("1 个片段 · 00:18");
    } finally {
      await dom.act(async () => {
        await i18n.changeLanguage("zh-CN");
      });
      await view.unmount();
    }
  } finally {
    dom.restore();
  }
});

test("剪辑台收到远端时间线后，旧的撤销快照不能覆盖远端改动", async () => {
  const dom = await installTimelineDom();
  const { ReactFlowProvider, useNodesData, useStoreApi } = await import("@xyflow/react");
  const { default: CutWorkspace } = await import("@/components/canvas-editor/cut-workspace");
  const { emptyTimeline } = await import("@/components/timeline-editor/model");
  const initial = emptyTimeline();
  const node: CanvasNode = {
    id: "cut1",
    type: "canvas",
    position: { x: 0, y: 0 },
    data: { kind: "cut", label: "剪辑", timeline: initial },
  };
  function Scene() {
    const store = useStoreApi<CanvasNode>();
    const current = useNodesData<CanvasNode>(node.id);
    const timeline = current?.data.timeline ?? initial;
    const receive = () => {
      store.getState().setNodes([
        {
          ...node,
          data: {
            ...node.data,
            timeline: {
              ...timeline,
              tracks: timeline.tracks.map((track) =>
                track.id === "voice1" ? { ...track, name: "远端配音" } : track,
              ),
            },
          },
        },
      ]);
    };
    return (
      <>
        <button type="button" onClick={receive} data-receive />
        <CutWorkspace id={node.id} timeline={timeline} active readOnly={false} />
      </>
    );
  }
  const view = await dom.mount(
    <ReactFlowProvider initialNodes={[node]}>
      <Scene />
    </ReactFlowProvider>,
  );
  try {
    const undo = view.container.querySelector<HTMLButtonElement>('button[aria-label="撤销"]')!;
    await dom.click(view.container.querySelector('button[aria-label="锁定"]'));
    expect(undo.disabled).toBe(false);
    await dom.click(view.container.querySelector("[data-receive]"));
    expect(view.container.textContent).toContain("远端配音");
    expect(undo.disabled).toBe(true);
  } finally {
    await view.unmount();
    dom.restore();
  }
});
