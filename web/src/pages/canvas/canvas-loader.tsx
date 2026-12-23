import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Logo } from "@/components/brand/logo";
import { FocusLoader } from "@/components/focus-loader";

/**
 * 进入画布前的加载层：连镜 Logo 做「开镜 · 对焦 · 光铺开」（docs/design/品牌Logo），
 * 产品名照旧聚焦显影；画布数据到了（ready）后退场。停留时长在 FocusLoader 里，和进后台共用。
 */
export function CanvasLoader({
  title,
  ready,
  onOpen,
  onDone,
}: {
  title?: string;
  ready: boolean;
  onOpen: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation(["collab", "common"]);
  return (
    <FocusLoader
      icon={<Logo size={56} animated />}
      plainIcon
      title={t("common:brand.name")}
      subtitle={title ? t("loader.openingTitled", { title }) : t("loader.opening")}
      label={title ? t("loader.openingCanvasTitled", { title }) : t("loader.opening")}
      ready={ready}
      onOpen={onOpen}
      onDone={onDone}
    />
  );
}

/** 入场结束后移除标记，后续新建节点直接显示。 */
const ENTERING_MS = 1200;

/** 画布首次打开时，让加载层退场与画布入场共用同一个时机。 */
export function CanvasEntrance({
  title,
  ready,
  cancelled = false,
  children,
}: {
  title?: string;
  ready: boolean;
  /** 会话结束时立即让出遮罩。 */
  cancelled?: boolean;
  children: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const entryTimer = useRef<number>(undefined);
  const [revealed, setRevealed] = useState(false);
  const onOpen = useCallback(() => {
    const root = host.current?.querySelector<HTMLElement>("[data-canvas-root]");
    if (!root) return;
    root.dataset.entering = "";
    window.clearTimeout(entryTimer.current);
    entryTimer.current = window.setTimeout(() => delete root.dataset.entering, ENTERING_MS);
  }, []);
  const onDone = useCallback(() => setRevealed(true), []);
  useEffect(() => () => window.clearTimeout(entryTimer.current), []);

  return (
    <div ref={host} className="contents">
      {children}
      {!revealed && !cancelled && (
        <CanvasLoader title={title} ready={ready} onOpen={onOpen} onDone={onDone} />
      )}
    </div>
  );
}
