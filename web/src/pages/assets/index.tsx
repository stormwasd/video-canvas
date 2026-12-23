import { useTranslation } from "react-i18next";
import { MotionConfig, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";

import { listVirtualHumans } from "@/api/virtual-human";
import { Segmented } from "@/components/home/segmented";
import {
  buildAssetsSearch,
  parseAssetsParams,
  type AssetsRoute,
  type AssetsTab,
} from "@/utils/assets/route-state";
import { filingUnconfigured } from "@/utils/virtual-human/virtual-human";

import { HistoryView } from "./history-view";
import { HumansView } from "./humans-view";
import { LibraryView } from "./library-view";
import { OfficialView } from "./official-view";

/** 范围从左到右的顺序，决定切换时内容滑入的方向 */
const TAB_ORDER: readonly AssetsTab[] = ["history", "library", "official", "humans"];

/**
 * 资产页（设计稿 docs/design/资产库）：大标题旁是「生成历史 / 个人资产库 / 音色库 / 真人库」四个范围。
 * 范围和个人资产库里的文件夹都写在地址栏（/assets?tab=library&folder=1f），刷新、后退能还原。
 * 各范围自己管内容和下面那条半透明工具条（筛选、搜索、新建）；分段控件放在标题旁不随范围重新挂载，滑块动画是连续的。
 */
export default function AssetsPage() {
  const { t } = useTranslation("editor");
  const [params, setParams] = useSearchParams();
  const parsed = parseAssetsParams(params);
  const humansHidden = useFilingUnconfigured();
  // 管理员没配虚拟人像库时不出「真人库」；直接打开 ?tab=humans 的旧链接回到生成历史
  const route: AssetsRoute =
    humansHidden && parsed.tab === "humans" ? { tab: "history", folder: null } : parsed;
  // 范围变了就记下切换方向：往右边的范围切，内容从右往左滑入，反之亦然（文件夹切换不算）
  const [prev, setPrev] = useState({ tab: route.tab, from: 16 });
  if (prev.tab !== route.tab) {
    const forward = TAB_ORDER.indexOf(route.tab) > TAB_ORDER.indexOf(prev.tab);
    setPrev({ tab: route.tab, from: forward ? 16 : -16 });
  }

  const go = useCallback(
    (next: AssetsRoute, options?: { replace?: boolean }) =>
      setParams(buildAssetsSearch(next), options),
    [setParams],
  );
  const changeFolder = useCallback(
    (folder: string | null, options?: { replace?: boolean }) =>
      go({ tab: "library", folder }, options),
    [go],
  );

  return (
    <div className="mx-auto w-full max-w-320 px-4 pb-24 md:px-10">
      <div className="flex flex-wrap items-center gap-5 pt-3 md:pt-5">
        <h1 className="text-[28px] font-semibold tracking-[-0.025em] md:text-[34px]">
          {t("assetsUi.title")}
        </h1>
        <Segmented<AssetsTab>
          variant="track"
          size="md"
          label={t("assetsUi.scope")}
          value={route.tab}
          onChange={(tab) => go({ tab, folder: null })}
          options={[
            { value: "history", label: t("assetsUi.history") },
            { value: "library", label: t("assetsUi.library") },
            { value: "official", label: t("assetsUi.official") },
            ...(humansHidden ? [] : [{ value: "humans" as const, label: t("assetsUi.humans") }]),
          ]}
        />
      </div>

      <MotionConfig reducedMotion="user">
        <motion.div
          key={route.tab}
          initial={{ opacity: 0, x: prev.from }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          {route.tab === "history" && <HistoryView />}
          {route.tab === "library" && (
            <LibraryView folder={route.folder} onFolderChange={changeFolder} />
          )}
          {route.tab === "official" && <OfficialView />}
          {route.tab === "humans" && <HumansView />}
        </motion.div>
      </MotionConfig>
    </div>
  );
}

/** 只读一次真人库的配置：管理员没配好虚拟人像库（或没有备案渠道）时为 true；读取中或失败都按已配置处理 */
function useFilingUnconfigured() {
  const [unconfigured, setUnconfigured] = useState(false);
  useEffect(() => {
    let active = true;
    listVirtualHumans()
      .then((list) => {
        if (active)
          setUnconfigured(
            filingUnconfigured({
              humans: list.items,
              filingReady: list.filingReady,
              filingChannels: list.filingChannels ?? [],
            }),
          );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return unconfigured;
}
