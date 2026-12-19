import { describe, expect, test } from "bun:test";

import { createDefaultScene } from "@/utils/director/scene";
import {
  FOUR_ANGLE_SPECS,
  buildFourAngleCameras,
  computeSceneFocus,
  sheetGridOf,
} from "@/utils/director/scene-pack";

describe("director scene-pack (4机位场景锁定)", () => {
  test("computeSceneFocus 按所有可见道具与人物包围盒算中心，忽略隐藏对象", () => {
    const scene = createDefaultScene();
    scene.props = [
      { id: "p1", name: "长桌", shape: "table", x: 2, z: -2, yaw: 0, w: 2, h: 0.8, d: 1 },
      { id: "p2", name: "隐藏墙", shape: "wall", x: 20, z: 20, yaw: 0, w: 4, h: 3, d: 0.2, hidden: true },
    ];
    scene.characters = [
      { ...scene.characters[0], x: -2, z: 2 },
    ];
    const focus = computeSceneFocus(scene);
    expect(focus.cx).toBeCloseTo(0.3, 1);
    expect(focus.cz).toBeCloseTo(-0.05, 1);
    expect(focus.radius).toBeGreaterThan(2);
  });

  test("buildFourAngleCameras 生成 4 台标准机位并保留原有道具和人物", () => {
    const scene = createDefaultScene();
    scene.props = [
      { id: "p1", name: "供桌", shape: "table", x: 0, z: -1, yaw: 0, w: 2.2, h: 0.9, d: 0.8 },
    ];
    let seq = 0;
    const next = buildFourAngleCameras(scene, "16:9", () => `cam_${++seq}`);
    expect(next.cameras).toHaveLength(4);
    expect(next.cameras.map((c) => c.name)).toEqual(FOUR_ANGLE_SPECS.map((s) => s.name));
    expect(next.activeCameraId).toBe("cam_1");
    expect(next.props).toEqual(scene.props);
    expect(next.characters).toEqual(scene.characters);
    // 正面机位在 +z，反向机位在 -z，左右 45° 对称在 -x / +x
    expect(next.cameras[0].z).toBeGreaterThan(next.cameras[3].z);
    expect(next.cameras[1].x).toBeLessThan(next.cameras[2].x);
    expect(next.cameras.every((c) => c.aspect === "16:9")).toBe(true);
  });

  test("sheetGridOf 按机位数量选择 1×1 / 2×1 / 2×2 拼图", () => {
    expect(sheetGridOf(1)).toEqual({ cols: 1, rows: 1 });
    expect(sheetGridOf(2)).toEqual({ cols: 2, rows: 1 });
    expect(sheetGridOf(3)).toEqual({ cols: 2, rows: 2 });
    expect(sheetGridOf(4)).toEqual({ cols: 2, rows: 2 });
  });
});
