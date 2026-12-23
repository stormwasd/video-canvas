import { expect, spyOn, test } from "bun:test";
import i18n from "i18next";
import { MemoryRouter } from "react-router";

import { AssetPickerDialog } from "@/components/assets/asset-picker-dialog";
import { CreditUsageBody, ProjectCreditUsagePill } from "@/components/project-credit-usage";
import AssetsPage from "@/pages/assets";
import DramaListPage from "@/pages/drama";
import { installDom } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";
import type { DramaWorkspace } from "@/pages/drama/workspace/use-workspace";

test("英文资产页和短剧首页显示本地化的导航、筛选和上传入口", async () => {
  const dom = await installDom();
  const get = spyOn(service, "get").mockResolvedValue({ items: [], total: 0 });
  const view = await dom.mount(
    <MemoryRouter>
      <AssetsPage />
      <DramaListPage />
    </MemoryRouter>,
  );
  try {
    await dom.act(() => i18n.changeLanguage("en-US").then(() => undefined));
    const text = view.container.textContent;
    for (const label of [
      "Generation history",
      "Personal asset library",
      "Sort",
      "Drama Studio",
      "My dramas",
      "Upload a script or novel",
      "Choose file",
    ]) {
      expect(text).toContain(label);
    }
  } finally {
    await view.unmount();
    await i18n.changeLanguage("zh-CN");
    get.mockRestore();
    dom.restore();
  }
});

test("素材弹窗与积分明细打开时随语言切换更新", async () => {
  const dom = await installDom();
  const get = spyOn(service, "get").mockImplementation(
    async (path) =>
      (path.endsWith("/credit-usage")
        ? { total_credits: 0, partial_history: false, categories: [], models: [] }
        : path.endsWith("/folders")
          ? []
          : { items: [] }) as never,
  );
  const view = await dom.mount(
    <>
      <ProjectCreditUsagePill scope="canvas" projectId="project" />
      <CreditUsageBody
        usage={{ totalCredits: 0, partialHistory: false, categories: [], models: [] }}
        filter="all"
        onFilter={() => {}}
        failed={false}
        retry={() => {}}
      />
      <AssetPickerDialog open onOpenChange={() => {}} onConfirm={() => {}} />
    </>,
  );

  try {
    const picker = document.querySelector('[data-slot="asset-picker"]');
    expect(picker?.textContent).toContain("还没有资产");
    await dom.act(() => i18n.changeLanguage("en-US").then(() => undefined));
    expect(picker?.textContent).toContain("No assets yet");
    expect(picker?.textContent).toContain("0 assets selected");
    expect(picker?.querySelector('[placeholder="Search file names"]')).not.toBeNull();
    expect(view.container.querySelector('[aria-label="Canvas usage 0 credits"]')).not.toBeNull();
    expect(view.container.textContent).toContain("No settled credit usage yet");
  } finally {
    await view.unmount();
    await i18n.changeLanguage("zh-CN");
    get.mockRestore();
    dom.restore();
  }
});

test("短剧总览、工序和片场入口跟随当前语言，保留项目标题", async () => {
  const dom = await installDom();
  const { ViewToggle } = await import("@/pages/drama/workspace/assets-area");
  const { DramaWorkspaceContext } = await import("@/pages/drama/workspace/context");
  const { EpisodeRail } = await import("@/pages/drama/workspace/episode-rail");
  const { OverviewArea } = await import("@/pages/drama/workspace/overview-area");
  const { StageTabs } = await import("@/pages/drama/workspace/stage-tabs");
  const { StoryboardBatchButton } = await import("@/pages/drama/workspace/storyboard-batch-dialog");
  const workspace = {
    drama: {
      id: "drama-1",
      canvasId: "",
      title: "剧本总稿",
      status: "ready",
      phase: "done",
      episodes: [],
      ratio: "16:9",
      episodeSeconds: 60,
      outlineMd: "",
    },
    jobs: [],
  } as unknown as DramaWorkspace;
  const noop = () => {};
  const view = await dom.mount(
    <MemoryRouter>
      <DramaWorkspaceContext.Provider value={workspace}>
        <StageTabs stage="overview" hints={{}} onChange={noop} />
        <OverviewArea onGo={noop} onOpenDoc={noop} onBreakdownOpen={noop} />
        <EpisodeRail stage="studio" ep={1} onPick={noop} onDoc={noop} />
        <ViewToggle view="list" onChange={noop} />
        <StoryboardBatchButton current={1} storyboard={{ maxSeconds: 12 }} />
      </DramaWorkspaceContext.Provider>
    </MemoryRouter>,
  );
  try {
    expect(view.container.textContent).toContain("制作进度");
    await dom.act(() => i18n.changeLanguage("en-US").then(() => undefined));
    for (const label of [
      "Overview",
      "Production progress",
      "Overall progress",
      "Next steps",
      "Outline",
      "Characters",
      "Locations",
      "Canvas",
      "Batch generate scripts",
      "剧本总稿",
    ]) {
      expect(view.container.textContent).toContain(label);
    }
  } finally {
    await view.unmount();
    await i18n.changeLanguage("zh-CN");
    dom.restore();
  }
});
