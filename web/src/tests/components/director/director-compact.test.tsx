import { expect, test } from "bun:test";
import { installStaticMotionDom } from "@/tests/helpers/dom";
import { DirectorDrawer } from "@/components/director/director-drawer";
import { useDirectorStore } from "@/store/director";
import { addCamera, createDefaultScene } from "@/utils/director/scene";
import { DirectorSidebar } from "@/components/director/director-sidebar";
import { DirectorTimeline } from "@/components/director/director-timeline";
import { useCameraMove } from "@/components/director/use-camera-move";
import { DirectorAssets } from "@/components/director/director-assets";

test("资产抽屉的折叠只关闭当前抽屉，不改变桌面偏好", async () => {
  const dom = await installStaticMotionDom();
  const store = useDirectorStore.getState();
  const scene = createDefaultScene();
  store.open("target", scene);
  store.setAssetTab("camera");
  const initial = useDirectorStore.getState();
  try {
    const view = await dom.mount(
      <DirectorDrawer title="打开资产" side="left" icon={<span />}>
        {(close) => <DirectorAssets onCameraFromView={() => {}} onCollapse={close} />}
      </DirectorDrawer>,
    );
    try {
      await dom.click(view.container.querySelector("button"));
      await dom.flush();
      expect(document.querySelector('[data-slot="sheet-content"]')).toBeTruthy();
      expect(document.querySelector('[data-slot="sheet-close"]')).toBeNull();
      expect(
        document.querySelector('[data-slot="sheet-title"]')?.classList.contains("sr-only"),
      ).toBe(true);
      await dom.click(document.querySelector('button[aria-label="折叠资产面板"]'));
      await dom.flush();
      expect(view.container.querySelector("button")?.getAttribute("aria-expanded")).toBe("false");
      expect(useDirectorStore.getState().assetsOpen).toBe(initial.assetsOpen);
      expect(useDirectorStore.getState().panels).toBe(initial.panels);
      expect(useDirectorStore.getState().scene).toBe(initial.scene);
    } finally {
      await view.unmount();
    }
  } finally {
    store.close();
    useDirectorStore.setState(store, true);
    dom.restore();
  }
});
test("属性和时间轴抽屉复用选中对象与播放位置", async () => {
  const dom = await installStaticMotionDom();
  const store = useDirectorStore.getState();
  const scene = createDefaultScene();
  store.open("target", scene);
  store.setAssetTab("camera");
  store.select(scene.characters[0]!.id);
  store.setTime(1);
  try {
    for (const side of ["right", "bottom"] as const) {
      const view = await dom.mount(<PanelDrawer side={side} title="测试面板" />);
      try {
        await dom.click(view.container.querySelector("button"));
        await dom.flush();
        const sheet = document.querySelector('[data-slot="sheet-content"]');
        expect(sheet?.querySelector(side === "right" ? "aside" : "section")).toBeTruthy();
        expect(sheet?.hasAttribute("data-director-menu")).toBe(true);
        expect(useDirectorStore.getState().t).toBe(1);
        expect(useDirectorStore.getState().selectedId).toBe(scene.characters[0]!.id);
      } finally {
        await view.unmount();
      }
    }
  } finally {
    store.close();
    useDirectorStore.setState(store, true);
    dom.restore();
  }
});

function PanelDrawer({ side, title }: { side: "right" | "bottom"; title: string }) {
  const scene = useDirectorStore((state) => state.scene);
  const move = useCameraMove(scene);
  return (
    <DirectorDrawer side={side} title={title} icon={<span />}>
      {() => (side === "right" ? <DirectorSidebar /> : <DirectorTimeline move={move} />)}
    </DirectorDrawer>
  );
}

test("关闭并重新打开时间轴抽屉后保留临时运镜设置", async () => {
  const dom = await installStaticMotionDom();
  const initial = useDirectorStore.getState();
  initial.open("director", addCamera(createDefaultScene(), () => "cam2").scene);
  try {
    const view = await dom.mount(<PanelDrawer side="bottom" title="时间轴" />);
    const trigger = view.container.querySelector("button");
    const drawer = () => document.querySelector('[data-slot="sheet-content"]');
    try {
      await dom.click(trigger);
      await dom.flush();
      const moveButton = Array.from(drawer()!.querySelectorAll("button")).find(
        (button) => button.textContent === "A→B 运镜",
      );
      expect(moveButton).toBeDefined();
      await dom.click(moveButton);
      const duration = () =>
        drawer()?.querySelector<HTMLSelectElement>('select[aria-label="运镜时长"]');
      await dom.act(async () => {
        duration()!.value = "7";
        duration()!.dispatchEvent(new window.Event("change", { bubbles: true }));
      });
      expect(duration()?.value).toBe("7");
      await dom.click(drawer()?.querySelector('[data-slot="sheet-close"]'));
      await dom.flush();
      expect(drawer()).toBeNull();
      await dom.click(trigger);
      await dom.flush();
      expect(duration()?.value).toBe("7");
    } finally {
      await view.unmount();
    }
  } finally {
    useDirectorStore.setState(initial, true);
    dom.restore();
  }
});
