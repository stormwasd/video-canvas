import { ReactFlowProvider } from "@xyflow/react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useParams } from "react-router";
import { useCanvasLock } from "@/hooks/use-canvas-lock";
import { useCanvasOpening } from "@/hooks/use-canvas-opening";
import { useAgentSettings } from "@/store/agent-settings";
import { getCanvasTitle } from "@/utils/canvas/title-cache";

import { CanvasEntrance } from "./canvas-loader";
import { Flow } from "./flow";
import { prefetchPetAssets } from "./pet/use-pet-assets";

export default function Canvas() {
  const { id } = useParams();
  const { t } = useTranslation("collab");

  /**
   * 同一张画布只让一个标签页编辑：
   * 拿不到锁不是拦住，而是以只读预览打开（只读云端、不碰草稿），对方关闭后自动转成可编辑。
   * 被要求让位时要先存盘，所以把编辑器的 saveNow 交出去。
   */
  const saveRef = useRef<() => Promise<boolean>>(() => Promise.resolve(true));
  const lock = useCanvasLock(id, { onYield: () => saveRef.current() });
  const { opened, error, mountSeq, readOnly, replace } = useCanvasOpening(id, lock.status);

  // 桌宠素材和画布数据并行拉：等画布加载完、外壳挂上时素材多半已经到了
  const petSkin = useAgentSettings((s) => s.pet.skin);
  const petHidden = useAgentSettings((s) => s.pet.mode === "hidden");
  useEffect(() => {
    if (!petHidden) prefetchPetAssets(petSkin);
  }, [petSkin, petHidden]);

  const current = opened && opened.canvas.id === id ? opened : null;
  if (!id) return null;
  if (current?.canvas.collaborationActive)
    return <Navigate to={`/canvas/${id}/collaboration`} replace />;
  if (error) return <div className="grid min-h-svh place-items-center">{t("page.loadFailed")}</div>;
  return (
    <CanvasEntrance key={id} title={current?.canvas.title ?? getCanvasTitle(id)} ready={!!current}>
      {current && (
        <ReactFlowProvider>
          <Flow
            // 只读转可编辑时数据是重新拉的：模型和绘制都得跟着换一份，别拿旧节点接着渲染
            key={`${id}:${current.canvas.version}:${mountSeq}`}
            canvas={current.canvas}
            recovery={current.recovery}
            readOnly={readOnly}
            takeoverState={lock.takeoverState}
            onTakeover={lock.takeover}
            saveRef={saveRef}
            onConflict={(latest) => replace({ canvas: latest, recovery: null })}
          />
        </ReactFlowProvider>
      )}
    </CanvasEntrance>
  );
}
