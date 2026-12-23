import { useCallback, useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { useDirectorStore } from "@/store/director";
import type { DirectorScene } from "@/types";
import { cameraMoveScene, type CameraMove } from "@/utils/director/camera-move";
import { DIRECTOR_FPS, frameCount } from "@/utils/director/scene";

/** 独立播放头只通知时间轴和取景窗，不驱动整个工作台重绘或触发场景保存。 */
export function useCameraMove(scene: DirectorScene | null) {
  const [useFrame] = useState(() => create<{ frame: number }>(() => ({ frame: 0 })));
  const [config, setConfig] = useState<CameraMove | null>(null);
  const [playing, setPlaying] = useState(false);
  const shot = useMemo(
    () => (scene && config ? cameraMoveScene(scene, config) : null),
    [scene, config],
  );
  const last = shot ? frameCount(shot.duration) - 1 : 0;
  const seek = useCallback(
    (frame: number) => {
      setPlaying(false);
      useFrame.setState({ frame });
    },
    [useFrame],
  );
  const change = (next: CameraMove | null) => {
    seek(0);
    setConfig(next);
  };
  const enter = () => {
    if (!scene) return;
    if (useDirectorStore.getState().playing) useDirectorStore.getState().setPlaying(false);
    const from = scene.activeCameraId || scene.cameras[0]?.id || "";
    change({
      from,
      to: scene.cameras.find((c) => c.id !== from)?.id ?? "",
      duration: scene.duration,
    });
  };
  const toggle = useCallback(() => {
    if (!last) return;
    if (useFrame.getState().frame >= last) useFrame.setState({ frame: 0 });
    setPlaying((value) => !value);
  }, [last, useFrame]);

  if (!last && playing) setPlaying(false);
  useEffect(() => {
    if (!last) {
      useFrame.setState({ frame: 0 });
      return;
    }
    if (!playing) return;
    let start: number | undefined;
    const offset = useFrame.getState().frame;
    let timer = requestAnimationFrame(function tick(now) {
      start ??= now;
      const frame = Math.min(
        last,
        offset + Math.floor((Math.max(0, now - start) * DIRECTOR_FPS) / 1000),
      );
      if (frame !== useFrame.getState().frame) useFrame.setState({ frame });
      if (frame === last) setPlaying(false);
      else timer = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(timer);
  }, [last, playing, useFrame]);
  return { config, shot, useFrame, playing, enter, change, toggle, seek, last };
}
export type CameraMoveController = ReturnType<typeof useCameraMove>;
