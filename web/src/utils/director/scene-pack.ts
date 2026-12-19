import type { DirectorAspect, DirectorCamera, DirectorScene } from "@/types";

import { type ExportResolution, exportSize } from "./export";
import { loadFigureModels } from "./figure";
import { createShotRenderer } from "./render";
import { lookAngles } from "./sample";
import { TARGET_HEIGHT } from "./scene";

/** 4 机位标准建筑/短剧布景机位定义（主视角、左45°、右45°、反向机位） */
export const FOUR_ANGLE_SPECS = [
  { key: "front", name: "正面主视角", angleDeg: 0, heightOffset: 0.35, fov: 48 },
  { key: "left45", name: "左侧45°", angleDeg: -45, heightOffset: 0.45, fov: 48 },
  { key: "right45", name: "右侧45°", angleDeg: 45, heightOffset: 0.45, fov: 48 },
  { key: "reverse", name: "反向机位", angleDeg: 180, heightOffset: 0.45, fov: 48 },
] as const;

export type SceneFocus = {
  cx: number;
  cy: number;
  cz: number;
  radius: number;
};

/**
 * 计算场景中所有可见道具和人物的水平包围中心与半径，用于一键自动布置 4 台锁定空间几何的机位。
 * 场景为空时以原点人物胸口 (0, 1.3, 0)、半径 2.4m 兜底。
 */
export function computeSceneFocus(scene: DirectorScene): SceneFocus {
  const xs: number[] = [];
  const zs: number[] = [];
  const hs: number[] = [];

  for (const prop of scene.props) {
    if (prop.hidden) continue;
    const hw = Math.max(0.2, prop.w / 2);
    const hd = Math.max(0.2, prop.d / 2);
    xs.push(prop.x - hw, prop.x + hw);
    zs.push(prop.z - hd, prop.z + hd);
    hs.push(Math.max(0.6, prop.h * 0.55));
  }
  for (const ch of scene.characters) {
    if (ch.hidden) continue;
    xs.push(ch.x - 0.4, ch.x + 0.4);
    zs.push(ch.z - 0.4, ch.z + 0.4);
    hs.push(TARGET_HEIGHT * (ch.scale || 1));
  }

  if (xs.length === 0) {
    return { cx: 0, cy: TARGET_HEIGHT, cz: 0, radius: 2.4 };
  }
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const radius = Math.max(1.8, Math.hypot((maxX - minX) / 2, (maxZ - minZ) / 2));
  const avgH = hs.reduce((a, b) => a + b, 0) / hs.length;
  const cy = Math.min(2.2, Math.max(0.9, avgH));
  return { cx, cy, cz, radius };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * 为当前 3D 场景一键生成 4 台围绕空间中心的固定机位（正面 / 左45° / 右45° / 反向），
 * 保持家具、门窗和人物相对几何位置 100% 一致，适合导出 2×2 四视角底图给 AI 生写实空镜。
 */
export function buildFourAngleCameras(
  scene: DirectorScene,
  aspect?: DirectorAspect,
  newId: () => string = () => `cam_${crypto.randomUUID().slice(0, 8)}`,
): DirectorScene {
  const active = scene.cameras.find((c) => c.id === scene.activeCameraId) ?? scene.cameras[0];
  const camAspect: DirectorAspect = aspect ?? active?.aspect ?? "16:9";
  const focus = computeSceneFocus(scene);
  const dist = Math.min(10, Math.max(4.4, focus.radius * 2.15));

  const cameras: DirectorCamera[] = FOUR_ANGLE_SPECS.map((spec) => {
    const rad = (spec.angleDeg * Math.PI) / 180;
    const x = round2(focus.cx + Math.sin(rad) * dist);
    const z = round2(focus.cz + Math.cos(rad) * dist);
    const y = round2(Math.max(1.5, focus.cy + spec.heightOffset));
    const { yaw, pitch } = lookAngles([x, y, z], [focus.cx, focus.cy, focus.cz]);
    return {
      id: newId(),
      name: spec.name,
      x,
      y,
      z,
      yaw: round2(yaw),
      pitch: round2(pitch),
      fov: spec.fov,
      aspect: camAspect,
      keys: [],
    };
  });

  return {
    ...scene,
    cameras,
    activeCameraId: cameras[0].id,
  };
}

export type ScenePackFrame = {
  cameraId: string;
  cameraName: string;
  aspect: DirectorAspect;
  blob: Blob;
  width: number;
  height: number;
};

export type ScenePackExport = {
  sheetBlob: Blob;
  sheetAspect: number;
  sheetWidth: number;
  sheetHeight: number;
  frames: ScenePackFrame[];
};

const DIVIDER_PX = 4;

/** 计算多机位拼图的行列数（2 张横向 2×1，3-4 张标准 2×2，1 张 1×1） */
export function sheetGridOf(count: number): { cols: number; rows: number } {
  if (count <= 1) return { cols: 1, rows: 1 };
  if (count === 2) return { cols: 2, rows: 1 };
  return { cols: 2, rows: 2 };
}

/**
 * 离屏拍摄所选机位在 t=0 的静态构图 PNG，并拼成无黑边、带清晰角标的多视角场景底图（2×2 或 2×1），
 * 无需 WebCodecs，所有浏览器毫秒级完成，可直接放回短剧画布连给生图模型渲染写实多机位空镜。
 */
export async function renderSceneMultiViewPack(input: {
  scene: DirectorScene;
  cameraIds: string[];
  resolution: ExportResolution;
  t?: number;
}): Promise<ScenePackExport> {
  const { scene, resolution } = input;
  const t = input.t ?? 0;
  const targets = input.cameraIds
    .map((id) => scene.cameras.find((c) => c.id === id))
    .filter((c): c is DirectorCamera => !!c)
    .slice(0, 4);

  if (targets.length === 0) {
    throw new Error("请至少勾选 1 台机位");
  }

  await loadFigureModels(scene.characters.map((c) => c.model ?? "male"));
  const shot = createShotRenderer();
  const frames: ScenePackFrame[] = [];
  const bitmaps: ImageBitmap[] = [];

  // 单格尺寸：拼 2×2 时每格用 720p 或 960 长边，避免总图过大同时保持清晰线稿/几何边界
  const cellRes: ExportResolution = targets.length > 1 ? "720p" : resolution;
  const baseAspect = targets[0].aspect;
  const cellSize = exportSize(baseAspect, cellRes);

  try {
    for (const cam of targets) {
      const sz = targets.length > 1 ? cellSize : exportSize(cam.aspect, cellRes);
      shot.setSize(sz.width, sz.height);
      shot.render(scene, cam.id, t);
      const blob = await shot.toBlob("image/png");
      frames.push({
        cameraId: cam.id,
        cameraName: cam.name,
        aspect: cam.aspect,
        blob,
        width: sz.width,
        height: sz.height,
      });
      bitmaps.push(await createImageBitmap(blob));
    }

    const { cols, rows } = sheetGridOf(frames.length);
    const totalW = cols * cellSize.width + (cols - 1) * DIVIDER_PX;
    const totalH = rows * cellSize.height + (rows - 1) * DIVIDER_PX;

    const canvas = document.createElement("canvas");
    canvas.width = totalW;
    canvas.height = totalH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("浏览器不支持 2D 画布合成");

    ctx.fillStyle = "#18181b";
    ctx.fillRect(0, 0, totalW, totalH);

    for (let i = 0; i < bitmaps.length; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = col * (cellSize.width + DIVIDER_PX);
      const y = row * (cellSize.height + DIVIDER_PX);
      ctx.drawImage(bitmaps[i], x, y, cellSize.width, cellSize.height);

      // 多格时在左上角打小号半透明机位角标，方便创作者和生图模型对齐视角
      if (bitmaps.length > 1) {
        const tag = `${i + 1}. ${frames[i].cameraName}`;
        const fontSize = Math.max(18, Math.round(cellSize.height * 0.032));
        ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
        const padX = Math.round(fontSize * 0.55);
        const padY = Math.round(fontSize * 0.3);
        const textW = ctx.measureText(tag).width;
        const boxH = fontSize + padY * 2;
        ctx.fillStyle = "rgba(0, 0, 0, 0.58)";
        ctx.fillRect(x + 12, y + 12, textW + padX * 2, boxH);
        ctx.fillStyle = "#ffffff";
        ctx.textBaseline = "middle";
        ctx.fillText(tag, x + 12 + padX, y + 12 + boxH / 2);
      }
    }

    // 3 台机位时，把第 4 格用第 1 台机位的俯视/参考提示铺成中性灰避免纯黑死区
    if (bitmaps.length === 3) {
      const x = cellSize.width + DIVIDER_PX;
      const y = cellSize.height + DIVIDER_PX;
      ctx.fillStyle = "#27272a";
      ctx.fillRect(x, y, cellSize.width, cellSize.height);
    }

    const sheetBlob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("多机位场景底图合成失败"))),
        "image/png",
      ),
    );

    return {
      sheetBlob,
      sheetAspect: totalW / totalH,
      sheetWidth: totalW,
      sheetHeight: totalH,
      frames,
    };
  } finally {
    for (const bmp of bitmaps) bmp.close();
    shot.dispose();
  }
}
