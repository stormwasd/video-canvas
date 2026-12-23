import { expect, test } from "bun:test";
import { cameraMoveScene } from "@/utils/director/camera-move";
import { exportCameras } from "@/utils/director/export";
import { sampleCamera, sampleCharacter } from "@/utils/director/sample";
import { addCamera, createDefaultScene, frameCount } from "@/utils/director/scene";

function fixture() {
  const scene = addCamera(createDefaultScene(), () => "end").scene;
  const [a, b] = scene.cameras;
  a.yaw = 170;
  a.keys = [
    { ...sampleCamera(a, 0), x: 2, t: 0, ease: "linear" },
    { ...sampleCamera(a, 0), x: 18, t: 2, ease: "linear" },
  ];
  b.keys = [{ ...sampleCamera(b, 0), yaw: -170, fov: 35, x: 10, t: 1, ease: "linear" }];
  const actor = scene.characters[0];
  actor.keys = [
    { x: 0, z: 0, yaw: 0, t: 0, ease: "linear" },
    { x: 6, z: 0, yaw: 0, t: 3, ease: "linear" },
  ];
  return { scene, move: { from: a.id, to: b.id, duration: 2.5 } };
}

test("临时运镜按首尾构图走最短角度，保留人物原来的时间与机位原轨", () => {
  const { scene, move } = fixture();
  const before = structuredClone(scene);
  const shot = cameraMoveScene(scene, move)!;
  const camera = shot.cameras[0];
  expect(shot.cameras).toHaveLength(1);
  expect(shot.activeCameraId).toBe(camera.id);
  expect(shot.duration).toBe(2.5);
  expect(sampleCamera(camera, 0)).toEqual(sampleCamera(scene.cameras[0], 0));
  const middle = sampleCamera(camera, 59 / 48);
  expect(middle.yaw).toBeCloseTo(180);
  expect(middle.x).toBeCloseTo(6);
  expect(sampleCharacter(shot.characters[0], 1).x).toBe(2);
  expect(scene).toEqual(before);
});

test("机位删除、重复或时长越界都不能回退为普通机位导出", () => {
  const { scene, move } = fixture();
  for (const patch of [
    { from: "missing" },
    { to: "missing" },
    { to: move.from },
    { duration: 0 },
    { duration: NaN },
    { duration: 2.2 },
    { duration: 16 },
  ]) {
    expect(cameraMoveScene(scene, { ...move, ...patch })).toBeNull();
  }
});

test("导出和预览的末帧都精确落在 B，不需要额外一帧", async () => {
  const { scene, move } = fixture();
  for (const duration of [1, 2.5, 5, 15]) {
    const shot = cameraMoveScene(scene, { ...move, duration })!;
    const samples: number[] = [];
    const [result] = await exportCameras(
      { scene: shot, cameraIds: [move.from], resolution: "720p", withFirstFrame: false },
      {
        async open(snapshot, id) {
          expect(snapshot).toBe(shot);
          expect(id).toBe(move.from);
          return {
            async renderFrame(t) {
              samples.push(t);
            },
            async encodeFrame() {},
            async snapshot() {
              return new Blob();
            },
            async finish() {
              return new Blob();
            },
            async cancel() {},
          };
        },
      },
    );
    expect(result.ok).toBeTrue();
    expect(samples).toHaveLength(frameCount(duration));
    expect(sampleCamera(shot.cameras[0], samples.at(-1)!)).toEqual(
      sampleCamera(scene.cameras[1], duration),
    );
  }
});
