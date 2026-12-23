import { expect, test } from "bun:test";
import { DirectorTimeline } from "@/components/director/director-timeline";
import { useCameraMove } from "@/components/director/use-camera-move";
import { useDirectorStore } from "@/store/director";
import { installDom } from "@/tests/helpers/dom";
import { addCamera, createDefaultScene } from "@/utils/director/scene";

function Timeline() {
  const scene = useDirectorStore((s) => s.scene);
  const move = useCameraMove(scene);
  return (
    <>
      <output>{move.shot?.duration ?? "—"}</output>
      <DirectorTimeline move={move} />
    </>
  );
}

test("切换、拖动、修改运镜时长不会改动原场景和播放头，删除机位后停止预览", async () => {
  const dom = await installDom();
  const initial = useDirectorStore.getState();
  const scene = addCamera(createDefaultScene(), () => "cam2").scene;
  initial.open("director", scene);
  initial.setTime(1.5);
  try {
    const view = await dom.mount(<Timeline />);
    const root = view.container;
    const button = (label: string) =>
      Array.from(root.querySelectorAll("button")).find((b) => b.textContent === label);
    try {
      expect(button("A→B 运镜")).toBeDefined();
      await dom.click(button("A→B 运镜"));
      const duration = root.querySelector<HTMLSelectElement>('select[aria-label="运镜时长"]')!;
      await dom.act(async () => {
        duration.value = "7";
        duration.dispatchEvent(new window.Event("change", { bubbles: true }));
      });
      expect(root.querySelector("output")?.textContent).toBe("7");
      const slider = root.querySelector<HTMLInputElement>('input[type="range"]')!;
      await dom.click(root.querySelector('button[title="播放运镜"]'));
      for (let i = 0; i < 30 && slider.value === "0"; i++) await dom.flush(25);
      expect(Number(slider.value)).toBeGreaterThan(0);
      await dom.type(slider, "167");
      expect(root.querySelector('button[title="播放运镜"]')).toBeTruthy();
      expect(root.textContent).toContain("F167");
      await dom.click(button("关键帧轨"));
      expect(useDirectorStore.getState().scene).toEqual(scene);
      expect(useDirectorStore.getState().t).toBe(1.5);
      await dom.click(button("A→B 运镜"));
      await dom.act(async () => initial.removeObject("cam2"));
      expect(root.querySelector("output")?.textContent).toBe("—");
      expect(root.textContent).toContain("至少需要两个机位");
      expect(root.querySelector('input[type="range"]')).toBeNull();
    } finally {
      await view.unmount();
    }
  } finally {
    useDirectorStore.setState(initial, true);
    dom.restore();
  }
});
