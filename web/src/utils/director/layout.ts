/** 取景框的宽高（像素） */
export type Frame = { width: number; height: number };

/** 浮窗里取景框的上限：宽 296；竖画幅时最高 236，免得浮窗把视口占满 */
export const FLOATING_FRAME = { width: 296, maxHeight: 236 } as const;

/**
 * 在给定的空间里放下最大的、保持画幅的取景框（左右分栏时用），结果取整。
 * 空间还没量出来（宽或高不是正数）时返回 0×0，调用方不画。
 * @param boxWidth 可用宽度
 * @param boxHeight 可用高度
 * @param ratio 画幅宽高比
 */
export function fitFrame(boxWidth: number, boxHeight: number, ratio: number): Frame {
  if (!(boxWidth > 0) || !(boxHeight > 0) || !(ratio > 0)) return { width: 0, height: 0 };
  if (boxWidth / boxHeight > ratio) {
    // 空间比画幅更扁：高度顶满
    return { width: Math.round(boxHeight * ratio), height: Math.round(boxHeight) };
  }
  return { width: Math.round(boxWidth), height: Math.round(boxWidth / ratio) };
}

/** 浮窗里的取景框：按宽度定高，竖画幅太高就按最大高度收 */
export function floatingFrame(ratio: number): Frame {
  const width = FLOATING_FRAME.width;
  const height = Math.round(width / ratio);
  if (height <= FLOATING_FRAME.maxHeight) return { width, height };
  return {
    width: Math.round(FLOATING_FRAME.maxHeight * ratio),
    height: FLOATING_FRAME.maxHeight,
  };
}

/** 可以拖动调节的面板：资产面板宽、属性栏宽、时间轴高、机位画面在分栏里占的比例 */
export type PanelKind = "assets" | "sidebar" | "timeline" | "split";

/** 各面板的尺寸；assets / sidebar 是宽（像素），timeline 是高（像素），split 是机位画面占视口区的比例 */
export type PanelSizes = Record<PanelKind, number>;

/** 各面板的范围和默认值 */
export const PANEL_LIMITS: Record<PanelKind, { min: number; max: number; default: number }> = {
  assets: { min: 200, max: 480, default: 272 },
  sidebar: { min: 240, max: 480, default: 280 },
  timeline: { min: 140, max: 480, default: 200 },
  split: { min: 0.25, max: 0.75, default: 0.5 },
};

export const DEFAULT_PANELS: PanelSizes = {
  assets: PANEL_LIMITS.assets.default,
  sidebar: PANEL_LIMITS.sidebar.default,
  timeline: PANEL_LIMITS.timeline.default,
  split: PANEL_LIMITS.split.default,
};

/** 左侧工具竖条的宽、顶栏的高（固定，不可调） */
export const NAV_WIDTH = 52;
export const HEADER_HEIGHT = 48;

/** 无论面板怎么拖，3D 视口区至少留这么大 */
export const MIN_VIEWPORT = { width: 360, height: 220 } as const;

/** 夹在这个面板自己的范围里；不是有限的数字就回默认值 */
export function clampPanel(kind: PanelKind, value: number): number {
  const { min, max, default: fallback } = PANEL_LIMITS[kind];
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/**
 * 按窗口大小把一组面板尺寸收到放得下：视口区至少留 MIN_VIEWPORT。
 * 窗口变小（或还原了很大的偏好）时用；宽不够先收资产面板、再收属性栏，高不够收时间轴，
 * 都不会收到比各自的最小值还小。
 * @param assetsOpen 资产面板展开着才占宽度
 */
export function fitPanels(
  sizes: PanelSizes,
  area: { width: number; height: number },
  assetsOpen: boolean,
): PanelSizes {
  let assets = clampPanel("assets", sizes.assets);
  let sidebar = clampPanel("sidebar", sizes.sidebar);
  let timeline = clampPanel("timeline", sizes.timeline);
  let overflow = NAV_WIDTH + (assetsOpen ? assets : 0) + sidebar + MIN_VIEWPORT.width - area.width;
  if (overflow > 0 && assetsOpen) {
    const cut = Math.min(overflow, assets - PANEL_LIMITS.assets.min);
    assets -= cut;
    overflow -= cut;
  }
  if (overflow > 0) {
    sidebar -= Math.min(overflow, sidebar - PANEL_LIMITS.sidebar.min);
  }
  const maxTimeline = area.height - HEADER_HEIGHT - MIN_VIEWPORT.height;
  timeline = Math.max(PANEL_LIMITS.timeline.min, Math.min(timeline, maxTimeline));
  return { assets, sidebar, timeline, split: clampPanel("split", sizes.split) };
}

/**
 * 拖某个面板时它能拉到多大：不超过自己的最大值，也要给视口区留够 MIN_VIEWPORT（拉到别的面板的尺寸不动）。
 * 比最小值还小时就取最小值。分栏比例没有这种限制，用它自己的范围。
 */
export function panelMax(
  kind: PanelKind,
  sizes: PanelSizes,
  area: { width: number; height: number },
  assetsOpen: boolean,
): number {
  const { min, max } = PANEL_LIMITS[kind];
  let room = max;
  if (kind === "assets") room = area.width - NAV_WIDTH - sizes.sidebar - MIN_VIEWPORT.width;
  if (kind === "sidebar") {
    room = area.width - NAV_WIDTH - (assetsOpen ? sizes.assets : 0) - MIN_VIEWPORT.width;
  }
  if (kind === "timeline") room = area.height - HEADER_HEIGHT - MIN_VIEWPORT.height;
  return Math.max(min, Math.min(max, room));
}

/** 窄屏布局断点：小于这个宽度时资产栏与右栏改为抽屉、时间轴默认折叠 */
export const COMPACT_LAYOUT_WIDTH = 768;

/** 时间轴折叠成单行工具条时的高度 */
export const COLLAPSED_TIMELINE_HEIGHT = 44;

export type TimelineLayoutMode = "expanded" | "compact" | "overlay";

export interface WorkbenchLayoutInput {
  area: { width: number; height: number };
  sizes: PanelSizes;
  /** 用户偏好：是否展开资产栏 */
  assetsOpen: boolean;
  /** 用户偏好：是否展开右栏（默认展开） */
  sidebarOpen?: boolean;
  /** 用户偏好：是否展开时间轴（默认展开；空间不足时自动折叠） */
  timelineOpen?: boolean;
}

export interface WorkbenchLayout {
  /** 预览不能停靠时 share 为零，用户原有的分栏比例保持不变。 */
  preview: { limited: boolean; share: number; maxShare: number };
  /** 规整后的尺寸偏好，不因自动折叠被修改 */
  sizes: PanelSizes;
  /** 即使偏好为收起，也要提前判断下次点击能否停靠，否则应直接弹出抽屉 */
  canDockAssets: boolean;
  /** 实际停靠在布局里的资产栏；为 false 时可由左侧工具竖条以抽屉打开 */
  assetsOpen: boolean;
  /** 实际停靠在布局里的右栏；为 false 时以抽屉打开 */
  sidebarOpen: boolean;
  timelineMode: TimelineLayoutMode;
  /** 时间轴占用布局高度：展开为原高度、折叠为单行条、overlay 时为 0（作为浮层） */
  timelineHeight: number;
  /** 中央 3D 视口可用空间 */
  viewport: Frame;
  /** 用户想展开但因空间/窄屏被自动收起的项；偏好保持不变 */
  autoCollapsed: { assets: boolean; sidebar: boolean; timeline: boolean };
}

/**
 * 按实际剩余宽高决定工作台停靠布局：
 * - 两侧栏与视口至少需要 `52 + 资产栏 + 360 + 右栏` 的宽度，时间轴展开至少需要 `48 + 220 + 时间轴` 的高度；
 * - 宽度不够先收资产栏，仍不够（右栏单独也放不下 360 宽视口）再收右栏；
 * - 高度不够把时间轴折成 44px 单行条；极短屏（不足 48 + 220 + 44）时间轴改为浮层，不挤压视口；
 * - 宽 < 768 时两侧栏默认都不停靠、时间轴默认折叠，作为抽屉/浮层打开。
 */
export function resolveWorkbenchLayout(input: WorkbenchLayoutInput): WorkbenchLayout {
  const width = Number.isFinite(input.area.width) ? Math.max(0, input.area.width) : 0;
  const height = Number.isFinite(input.area.height) ? Math.max(0, input.area.height) : 0;
  const sizes: PanelSizes = {
    assets: clampPanel("assets", input.sizes.assets),
    sidebar: clampPanel("sidebar", input.sizes.sidebar),
    timeline: clampPanel("timeline", input.sizes.timeline),
    split: clampPanel("split", input.sizes.split),
  };
  const compact = width < COMPACT_LAYOUT_WIDTH;
  const sidebarRequested = input.sidebarOpen ?? true;
  const timelineRequested = input.timelineOpen ?? true;
  const fitsWidth = (assets: number, sidebar: number) =>
    NAV_WIDTH + assets + sidebar + MIN_VIEWPORT.width <= width;

  // 优先保留右栏；两栏一起放不下时，收起资产栏，必要时再收右栏。
  const roomForPanels =
    !compact && height >= HEADER_HEIGHT + MIN_VIEWPORT.height + COLLAPSED_TIMELINE_HEIGHT;
  const canDockAssets =
    roomForPanels &&
    height >= HEADER_HEIGHT + MIN_VIEWPORT.height + sizes.timeline &&
    fitsWidth(sizes.assets, sidebarRequested ? sizes.sidebar : 0);
  const assetsOpen = input.assetsOpen && canDockAssets;
  const sidebarOpen = sidebarRequested && roomForPanels && fitsWidth(0, sizes.sidebar);

  const bodyHeight = Math.max(0, height - HEADER_HEIGHT);
  let timelineMode: TimelineLayoutMode;
  if (!timelineRequested) {
    timelineMode =
      bodyHeight >= MIN_VIEWPORT.height + COLLAPSED_TIMELINE_HEIGHT ? "compact" : "overlay";
  } else if (!compact && bodyHeight >= sizes.timeline + MIN_VIEWPORT.height) {
    timelineMode = "expanded";
  } else if (bodyHeight >= MIN_VIEWPORT.height + COLLAPSED_TIMELINE_HEIGHT) {
    timelineMode = "compact";
  } else {
    timelineMode = "overlay";
  }
  const timelineHeight =
    timelineMode === "expanded"
      ? sizes.timeline
      : timelineMode === "compact"
        ? COLLAPSED_TIMELINE_HEIGHT
        : 0;
  const viewport: Frame = {
    width: Math.max(
      0,
      width - NAV_WIDTH - (assetsOpen ? sizes.assets : 0) - (sidebarOpen ? sizes.sidebar : 0),
    ),
    height: Math.max(0, bodyHeight - timelineHeight),
  };
  // 浮窗最高 236px，另留机位栏、参数行与上下边距。短窗口可手动唤起浮窗。
  const limited = compact || viewport.height < 330;
  const available = viewport.width > 0 ? 1 - MIN_VIEWPORT.width / viewport.width : 0;
  const maxShare =
    limited || available < PANEL_LIMITS.split.min ? 0 : Math.min(available, PANEL_LIMITS.split.max);
  return {
    preview: { limited, maxShare, share: Math.min(sizes.split, maxShare) },
    sizes,
    canDockAssets,
    assetsOpen,
    sidebarOpen,
    timelineMode,
    timelineHeight,
    viewport,
    autoCollapsed: {
      assets: input.assetsOpen && !assetsOpen,
      sidebar: sidebarRequested && !sidebarOpen,
      timeline: timelineRequested && timelineMode !== "expanded",
    },
  };
}
