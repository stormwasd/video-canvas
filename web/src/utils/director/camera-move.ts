import type { DirectorScene } from "@/types";
import { sampleCamera } from "./sample";
import { DIRECTOR_FPS, DURATION_RANGE, frameCount } from "./scene";

export type CameraMove = { from: string; to: string; duration: number };

/** 与离线渲染相同的帧时间。最后一帧早于片段时长一个帧间隔。 */
export const frameTime = (index: number) => index * (1 / DIRECTOR_FPS);

/** 只替换取景用的机位列表，保留原场景中的布景和人物轨道。 */
export function cameraMoveScene(
  scene: DirectorScene,
  { from, to, duration }: CameraMove,
): DirectorScene | null {
  const a = scene.cameras.find((c) => c.id === from);
  const b = scene.cameras.find((c) => c.id === to);
  const { min, max, step } = DURATION_RANGE;
  if (!a || !b || a === b || duration < min || duration > max || !Number.isInteger(duration / step))
    return null;
  const start = sampleCamera(a, 0);
  const end = sampleCamera(b, duration);
  return {
    ...scene,
    duration,
    activeCameraId: a.id,
    cameras: [
      {
        ...a,
        ...start,
        name: a.name + " → " + b.name,
        keys: [
          { ...start, t: 0, ease: "smooth" },
          { ...end, t: frameTime(frameCount(duration) - 1), ease: "smooth" },
        ],
      },
    ],
  };
}
