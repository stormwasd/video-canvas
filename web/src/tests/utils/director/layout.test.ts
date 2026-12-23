import { describe, expect, test } from "bun:test";

import {
  COLLAPSED_TIMELINE_HEIGHT,
  resolveWorkbenchLayout,
  DEFAULT_PANELS,
  FLOATING_FRAME,
  HEADER_HEIGHT,
  MIN_VIEWPORT,
  NAV_WIDTH,
  PANEL_LIMITS,
  clampPanel,
  fitFrame,
  fitPanels,
  floatingFrame,
  panelMax,
} from "@/utils/director/layout";

describe("取景框尺寸：在给定的空间里放下最大的、保持画幅的矩形", () => {
  test("空间比画幅更扁：高度顶满，两边留白", () => {
    expect(fitFrame(1000, 300, 16 / 9)).toEqual({ width: 533, height: 300 });
  });

  test("空间比画幅更窄：宽度顶满，上下留白", () => {
    expect(fitFrame(400, 600, 16 / 9)).toEqual({ width: 400, height: 225 });
  });

  test("竖画幅放进横向空间：高度顶满", () => {
    expect(fitFrame(800, 400, 9 / 16)).toEqual({ width: 225, height: 400 });
  });

  test("方画幅", () => {
    expect(fitFrame(500, 300, 1)).toEqual({ width: 300, height: 300 });
  });

  test("还没量出空间（0 或负数）时给 0，不画", () => {
    expect(fitFrame(0, 300, 16 / 9)).toEqual({ width: 0, height: 0 });
    expect(fitFrame(300, 0, 16 / 9)).toEqual({ width: 0, height: 0 });
    expect(fitFrame(-5, -5, 16 / 9)).toEqual({ width: 0, height: 0 });
  });

  test("结果都是整数，且不超出空间", () => {
    for (const ratio of [16 / 9, 9 / 16, 1, 4 / 3, 21 / 9]) {
      const frame = fitFrame(777, 433, ratio);
      expect(Number.isInteger(frame.width)).toBe(true);
      expect(Number.isInteger(frame.height)).toBe(true);
      expect(frame.width).toBeLessThanOrEqual(777);
      expect(frame.height).toBeLessThanOrEqual(433);
    }
  });
});

describe("浮窗的取景框", () => {
  test("横画幅按宽度定", () => {
    expect(floatingFrame(16 / 9)).toEqual({ width: FLOATING_FRAME.width, height: 167 });
  });

  test("竖画幅太高时按最大高度收，免得浮窗占满视口", () => {
    const frame = floatingFrame(9 / 16);
    expect(frame.height).toBe(FLOATING_FRAME.maxHeight);
    expect(frame.width).toBe(Math.round(FLOATING_FRAME.maxHeight * (9 / 16)));
  });
});

describe("面板尺寸", () => {
  const AREA = { width: 1400, height: 800 };

  test("默认值都在各自的范围内", () => {
    for (const kind of ["assets", "sidebar", "timeline", "split"] as const) {
      const { min, max, default: value } = PANEL_LIMITS[kind];
      expect(value).toBeGreaterThanOrEqual(min);
      expect(value).toBeLessThanOrEqual(max);
      expect(DEFAULT_PANELS[kind]).toBe(value);
    }
  });

  test("夹在各自的范围里；不是数字就回默认值", () => {
    expect(clampPanel("assets", 10)).toBe(PANEL_LIMITS.assets.min);
    expect(clampPanel("assets", 9999)).toBe(PANEL_LIMITS.assets.max);
    expect(clampPanel("assets", 300)).toBe(300);
    expect(clampPanel("split", 0.9)).toBe(PANEL_LIMITS.split.max);
    expect(clampPanel("sidebar", Number.NaN)).toBe(PANEL_LIMITS.sidebar.default);
  });

  test("窗口够大时尺寸原样不动", () => {
    expect(fitPanels({ assets: 300, sidebar: 320, timeline: 240, split: 0.4 }, AREA, true)).toEqual(
      { assets: 300, sidebar: 320, timeline: 240, split: 0.4 },
    );
  });

  test("窗口变窄：先收资产面板，再收属性栏，保证视口至少 MIN_VIEWPORT.width 宽", () => {
    const area = { width: 900, height: 800 };
    const fitted = fitPanels({ assets: 480, sidebar: 480, timeline: 200, split: 0.5 }, area, true);
    expect(NAV_WIDTH + fitted.assets + fitted.sidebar + MIN_VIEWPORT.width).toBeLessThanOrEqual(
      900,
    );
    expect(fitted.assets).toBeGreaterThanOrEqual(PANEL_LIMITS.assets.min);
    expect(fitted.sidebar).toBeGreaterThanOrEqual(PANEL_LIMITS.sidebar.min);
    // 先收资产面板
    expect(fitted.assets).toBe(PANEL_LIMITS.assets.min);
  });

  test("资产面板折叠时它不占宽度，不用为它让路", () => {
    const area = { width: 900, height: 800 };
    const fitted = fitPanels({ assets: 480, sidebar: 300, timeline: 200, split: 0.5 }, area, false);
    expect(fitted.sidebar).toBe(300);
  });

  test("窗口变矮：时间轴收一收，保证视口至少 MIN_VIEWPORT.height 高", () => {
    const area = { width: 1400, height: 500 };
    const fitted = fitPanels({ assets: 272, sidebar: 280, timeline: 400, split: 0.5 }, area, true);
    expect(HEADER_HEIGHT + fitted.timeline + MIN_VIEWPORT.height).toBeLessThanOrEqual(500);
  });

  test("再小的窗口也不会收到比最小值还小", () => {
    const fitted = fitPanels(DEFAULT_PANELS, { width: 300, height: 200 }, true);
    expect(fitted.assets).toBe(PANEL_LIMITS.assets.min);
    expect(fitted.sidebar).toBe(PANEL_LIMITS.sidebar.min);
    expect(fitted.timeline).toBe(PANEL_LIMITS.timeline.min);
  });

  test("拖动的上限：给视口留够最小宽度，不超过自己的最大值", () => {
    const sizes = { ...DEFAULT_PANELS, sidebar: 300 };
    expect(panelMax("assets", sizes, AREA, true)).toBe(PANEL_LIMITS.assets.max);
    const narrow = { width: 1000, height: 800 };
    expect(panelMax("assets", sizes, narrow, true)).toBe(
      1000 - NAV_WIDTH - 300 - MIN_VIEWPORT.width,
    );
    expect(panelMax("timeline", sizes, { width: 1400, height: 520 }, true)).toBe(
      520 - HEADER_HEIGHT - MIN_VIEWPORT.height,
    );
  });

  test("上限不会小于下限", () => {
    expect(panelMax("assets", DEFAULT_PANELS, { width: 100, height: 100 }, true)).toBe(
      PANEL_LIMITS.assets.min,
    );
  });
});

describe("按实际剩余空间自动折叠布局", () => {
  const minSizes = { assets: 200, sidebar: 240, timeline: 140, split: 0.5 };

  test("最小面板全开恰好需要 852×408，视口保持 360×220", () => {
    const layout = resolveWorkbenchLayout({
      area: { width: 852, height: 408 },
      sizes: minSizes,
      assetsOpen: true,
    });
    expect(layout.assetsOpen).toBe(true);
    expect(layout.sidebarOpen).toBe(true);
    expect(layout.timelineMode).toBe("expanded");
    expect(layout.timelineHeight).toBe(140);
    expect(layout.viewport).toEqual(MIN_VIEWPORT);
    expect(layout.autoCollapsed).toEqual({ assets: false, sidebar: false, timeline: false });
  });

  test("768×1024：先收资产栏，保留右栏，不改用户偏好", () => {
    const input = {
      area: { width: 768, height: 1024 },
      sizes: { ...DEFAULT_PANELS },
      assetsOpen: true,
    };
    const snapshot = structuredClone(input);
    const layout = resolveWorkbenchLayout(input);
    expect(layout.assetsOpen).toBe(false);
    expect(layout.sidebarOpen).toBe(true);
    expect(layout.timelineMode).toBe("expanded");
    expect(layout.viewport).toEqual({ width: 768 - NAV_WIDTH - 280, height: 1024 - 48 - 200 });
    expect(layout.viewport.width).toBeGreaterThanOrEqual(MIN_VIEWPORT.width);
    expect(layout.autoCollapsed).toEqual({ assets: true, sidebar: false, timeline: false });
    expect(layout.sizes).toEqual({ ...DEFAULT_PANELS });
    expect(input).toEqual(snapshot);
  });

  test("资产栏收起后右栏单独仍放不下时，再收右栏", () => {
    const layout = resolveWorkbenchLayout({
      area: { width: 768, height: 1024 },
      sizes: { ...DEFAULT_PANELS, sidebar: 480 },
      assetsOpen: true,
    });
    expect(layout.assetsOpen).toBe(false);
    expect(layout.sidebarOpen).toBe(false);
    expect(layout.viewport.width).toBe(768 - NAV_WIDTH);
    expect(layout.autoCollapsed.assets).toBe(true);
    expect(layout.autoCollapsed.sidebar).toBe(true);
  });

  test("812×375：收资产栏并把时间轴折成单行条，视口约 520×283", () => {
    const layout = resolveWorkbenchLayout({
      area: { width: 812, height: 375 },
      sizes: minSizes,
      assetsOpen: true,
    });
    expect(layout.assetsOpen).toBe(false);
    expect(layout.sidebarOpen).toBe(true);
    expect(layout.timelineMode).toBe("compact");
    expect(layout.timelineHeight).toBe(COLLAPSED_TIMELINE_HEIGHT);
    expect(layout.viewport).toEqual({
      width: 812 - NAV_WIDTH - 240,
      height: 375 - HEADER_HEIGHT - COLLAPSED_TIMELINE_HEIGHT,
    });
    expect(layout.autoCollapsed).toEqual({ assets: true, sidebar: false, timeline: true });
  });

  test("小于 768 宽：两侧栏默认都不停靠，时间轴默认折叠", () => {
    const layout = resolveWorkbenchLayout({
      area: { width: 700, height: 900 },
      sizes: { ...DEFAULT_PANELS },
      assetsOpen: true,
    });
    expect(layout.assetsOpen).toBe(false);
    expect(layout.sidebarOpen).toBe(false);
    expect(layout.timelineMode).toBe("compact");
    expect(layout.timelineHeight).toBe(COLLAPSED_TIMELINE_HEIGHT);
    expect(layout.viewport).toEqual({
      width: 700 - NAV_WIDTH,
      height: 900 - HEADER_HEIGHT - COLLAPSED_TIMELINE_HEIGHT,
    });
    expect(layout.autoCollapsed).toEqual({ assets: true, sidebar: true, timeline: true });
  });

  test("极短屏：时间轴作为浮层，不挤压中央视口", () => {
    const layout = resolveWorkbenchLayout({
      area: { width: 700, height: 250 },
      sizes: { ...DEFAULT_PANELS },
      assetsOpen: true,
    });
    expect(layout.timelineMode).toBe("overlay");
    expect(layout.timelineHeight).toBe(0);
    expect(layout.viewport.height).toBe(250 - HEADER_HEIGHT);
  });

  test("用户已收起时间轴时不再展开；宽屏右栏单独可放下才保留", () => {
    const collapsed = resolveWorkbenchLayout({
      area: { width: 1400, height: 900 },
      sizes: { ...DEFAULT_PANELS },
      assetsOpen: false,
      timelineOpen: false,
    });
    expect(collapsed.timelineMode).toBe("compact");
    expect(collapsed.assetsOpen).toBe(false);

    const fits = resolveWorkbenchLayout({
      area: { width: 900, height: 900 },
      sizes: { assets: 300, sidebar: 280, timeline: 200, split: 0.5 },
      assetsOpen: true,
    });
    expect(fits.assetsOpen).toBe(false);
    expect(fits.sidebarOpen).toBe(true);
    expect(fits.viewport.width).toBe(900 - NAV_WIDTH - 280);

    const excluded = resolveWorkbenchLayout({
      area: { width: 700, height: 900 },
      sizes: { ...DEFAULT_PANELS },
      assetsOpen: false,
      sidebarOpen: false,
    });
    expect(excluded.sidebarOpen).toBe(false);
    expect(excluded.viewport.width).toBe(700 - NAV_WIDTH);
  });

  test("非法尺寸不会产生负视口", () => {
    const layout = resolveWorkbenchLayout({
      area: { width: -10, height: Number.NaN },
      sizes: { assets: Number.NaN, sidebar: -1, timeline: 9999, split: 0.5 },
      assetsOpen: true,
    });
    expect(layout.viewport).toEqual({ width: 0, height: 0 });
    expect(layout.timelineMode).toBe("overlay");
  });
});

test("画面很宽但高度不够时不强行停靠面板", () => {
  const layout = resolveWorkbenchLayout({
    area: { width: 1440, height: 290 },
    sizes: DEFAULT_PANELS,
    assetsOpen: true,
  });
  expect(layout.assetsOpen).toBe(false);
  expect(layout.sidebarOpen).toBe(false);
  expect(layout.timelineMode).toBe("overlay");
});
test("折叠资产后窗口变窄，下一次点击可直接打开抽屉", () => {
  const layout = resolveWorkbenchLayout({
    area: { width: 800, height: 850 },
    sizes: DEFAULT_PANELS,
    assetsOpen: false,
  });
  expect(layout.canDockAssets).toBe(false);
});

describe("机位预览与实际可用空间", () => {
  test("矮窗口内即使保留分栏偏好，隐藏的预览也不分走视口", () => {
    const layout = resolveWorkbenchLayout({
      area: { width: 812, height: 375 },
      sizes: { ...DEFAULT_PANELS, sidebar: 240, split: 0.25 },
      assetsOpen: true,
    });
    expect(layout.viewport.width).toBe(520);
    expect(layout.preview.limited).toBe(true);
    expect(layout.preview.share).toBe(0);
  });
  test("超宽的旧分栏偏好按当前空间收窄，保留可拖动的分界线", () => {
    const sizes = { ...DEFAULT_PANELS, split: 0.75 };
    const layout = resolveWorkbenchLayout({
      area: { width: 1360, height: 900 },
      sizes,
      assetsOpen: true,
    });
    expect(layout.preview.share).toBeGreaterThan(0);
    expect(layout.preview.share).toBe(layout.preview.maxShare);
    expect(layout.viewport.width * (1 - layout.preview.share)).toBeCloseTo(MIN_VIEWPORT.width);
    expect(sizes.split).toBe(0.75);
    expect(
      resolveWorkbenchLayout({ area: { width: 2400, height: 900 }, sizes, assetsOpen: true })
        .preview.share,
    ).toBe(0.75);
  });
  test("最小分栏也会挤占主视口时仅提供浮窗", () => {
    const layout = resolveWorkbenchLayout({
      area: { width: 768, height: 1024 },
      sizes: DEFAULT_PANELS,
      assetsOpen: true,
    });
    expect(layout.preview.limited).toBe(false);
    expect(layout.preview.share).toBe(0);
  });
});
