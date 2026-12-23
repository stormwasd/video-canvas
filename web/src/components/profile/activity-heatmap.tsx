import i18n from "i18next";
import { useTranslation } from "react-i18next";
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import { Sparkles } from "lucide-react";
import { Link } from "react-router";

import type { ActivityDto, ActivityPeriod, ActivityPeriodDto } from "@/api/me/type";
import { cn } from "@/lib/utils";

import {
  buildHeatmap,
  moveCell,
  recentYearStart,
  tooltipLines,
  weekdayLabel,
  type CellPos,
  type HeatCell,
} from "./heatmap";
import { buildPeriodHeatmap, isActivityStrip } from "./period-heatmap";

/** 格子边长（px） */
const CELL = 11;
/** 格子间距（px） */
const GAP = 3;
/** 一格加间距 */
const STEP = CELL + GAP;
/** 左侧星期标签宽度 */
const LABEL_W = 24;
/** 顶部月份标签高度 */
const LABEL_H = 16;
/** 右侧留白：最后一列若是月份起点，"10月" 从该列左边画起，文字比一列宽，不留白会被 SVG 边界裁掉 */
const RIGHT_PAD = 16;
/** 左侧只标一、三、五 */
const WEEKDAY_ROWS = [1, 3, 5];

/** 格子的 key，也用来找 DOM 元素 */
const keyOf = (pos: CellPos) => `${pos.row}-${pos.col}`;

type Props =
  | { data: ActivityDto; year: number | null; period?: undefined }
  | {
      data: ActivityPeriodDto;
      period: ActivityPeriod;
      selectedBucket: number | null;
      onSelect: (bucket: number) => void;
    };

function cellLines(cell: HeatCell) {
  const [first, breakdown] = tooltipLines(cell.date, cell.day);
  if (!cell.bucket) return [first, breakdown];
  const count = cell.count
    ? i18n.t("profile:generations", { count: cell.count.toLocaleString(i18n.resolvedLanguage) })
    : i18n.t("profile:noneGenerated");
  return [
    `${cell.bucket.label} · ${count}`,
    breakdown,
    i18n.t("profile:settledCredits", {
      count: cell.bucket.credits.toLocaleString(i18n.resolvedLanguage),
    }),
  ];
}

/** 生成活跃热力图。日历和单行布局共用格子、主题色、键盘导航和 Tooltip。 */
export function ActivityHeatmap(props: Props) {
  const { t } = useTranslation("profile");
  const locale = i18n.resolvedLanguage;
  const { data, period } = props;
  const year = period ? (/^\d{4}$/.test(period) ? Number(period) : null) : props.year;
  const model = useMemo(() => {
    if (period && "buckets" in data) return buildPeriodHeatmap(data, period, locale);
    if ("days" in data) {
      return buildHeatmap({
        start: year === null ? recentYearStart(data.end) : data.start,
        end: data.end,
        days: data.days,
        locale,
      });
    }
    return buildHeatmap({ start: data.start, end: data.end, days: [], locale });
  }, [data, period, year, locale]);
  const strip = period && isActivityStrip(period);
  const rows = strip ? 1 : 7;
  const scrollRef = useRef<HTMLDivElement>(null);
  const cellRefs = useRef(new Map<string, SVGRectElement>());
  const [focusPos, setFocusPos] = useState<CellPos | null>(null);
  const [active, setActive] = useState<{ pos: CellPos; el: SVGRectElement } | null>(null);
  const windowKey =
    period && "buckets" in data ? `${period}:${data.start.slice(0, 10)}:${data.tz}` : model;
  const [prevWindow, setPrevWindow] = useState(windowKey);

  /** 切换统计范围时关闭旧提示。保留仍存在的焦点以匹配 DOM 中的实际焦点。 */
  if (prevWindow !== windowKey) {
    setPrevWindow(windowKey);
    setActive(null);
  }
  const cellAt = (pos: CellPos) => model.columns[pos.col]?.[pos.row] ?? null;
  const tabPos = focusPos && cellAt(focusPos) ? focusPos : model.lastCell;

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [windowKey]);

  const show = (pos: CellPos) => {
    const cell = cellAt(pos);
    const el = cellRefs.current.get(keyOf(pos));
    if (cell && el) setActive({ pos, el });
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (!tabPos) return;
    if (event.key === "Escape") {
      setActive(null);
      return;
    }
    if (period && (event.key === "Enter" || event.key === " ")) {
      const bucket = cellAt(tabPos)?.bucket;
      if (!bucket) return;
      event.preventDefault();
      if (!event.repeat) props.onSelect(bucket.index);
      return;
    }
    const next = moveCell(model, tabPos, event.key);
    const handled = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(
      event.key,
    );
    if (!next) {
      if (handled || event.key.startsWith("Page")) event.preventDefault();
      return;
    }
    event.preventDefault();
    setFocusPos(next);
    cellRefs.current.get(keyOf(next))?.focus();
  };

  const labelWidth = strip ? 2 : LABEL_W;
  const width = labelWidth + model.columns.length * STEP + (strip ? 30 : RIGHT_PAD);
  const height = LABEL_H + rows * STEP + (strip ? 2 : 0);
  const activeCell = active ? cellAt(active.pos) : null;
  const lines = activeCell ? cellLines(activeCell).filter(Boolean) : [];
  const hourly = period === "today" || period === "24h";
  const intermediate = period === "week" || period === "month" || period === "30d" || hourly;
  const totalLabel = year
    ? t("yearTotal", { year })
    : intermediate
      ? t("periodTotal")
      : t("lastYearTotal");

  return (
    <div className="grid min-w-0 gap-2">
      <div ref={scrollRef} className="min-w-0 overflow-x-auto overscroll-x-contain pb-1">
        <svg
          width={width}
          height={height}
          role="grid"
          aria-label={t("chartLabel")}
          aria-rowcount={rows}
          aria-colcount={model.columns.length}
          className="block"
          onKeyDown={onKeyDown}
          onMouseLeave={() => setActive(null)}
        >
          {model.months.map((month) => (
            <text
              key={`${month.col}-${month.label}`}
              aria-hidden
              x={labelWidth + month.col * STEP}
              y={10}
              className="fill-muted-foreground text-[10px]"
            >
              {month.label}
            </text>
          ))}
          {!strip &&
            WEEKDAY_ROWS.map((row) => (
              <text
                key={row}
                aria-hidden
                x={0}
                y={LABEL_H + row * STEP + CELL - 1}
                className="fill-muted-foreground text-[10px]"
              >
                {weekdayLabel(row)}
              </text>
            ))}
          {Array.from({ length: rows }, (_, row) => (
            <g key={row} role="row" aria-rowindex={row + 1}>
              {model.columns.map((column, col) => {
                const cell = column[row];
                if (!cell) return null;
                const pos = { row, col };
                const isTab = tabPos?.row === row && tabPos.col === col;
                const bucket = cell.bucket;
                const selected =
                  period && bucket ? props.selectedBucket === bucket.index : undefined;
                return (
                  <rect
                    key={col}
                    ref={(el) => {
                      if (el) cellRefs.current.set(keyOf(pos), el);
                      else cellRefs.current.delete(keyOf(pos));
                    }}
                    role="gridcell"
                    aria-colindex={col + 1}
                    tabIndex={isTab ? 0 : -1}
                    data-date={cell.date}
                    aria-label={cellLines(cell).filter(Boolean).join(t("cellSeparator"))}
                    aria-selected={selected}
                    aria-controls={bucket ? "profile-period-usage" : undefined}
                    x={labelWidth + col * STEP}
                    y={LABEL_H + row * STEP}
                    width={CELL}
                    height={CELL}
                    rx={2}
                    style={{ fill: `var(--heat-${cell.level})` }}
                    className={cn(
                      "focus-visible:stroke-foreground outline-none focus-visible:stroke-[1.5]",
                      bucket && "cursor-pointer",
                      selected && "stroke-foreground stroke-[1.5]",
                    )}
                    onClick={period && bucket ? () => props.onSelect(bucket.index) : undefined}
                    onMouseEnter={() => show(pos)}
                    onFocus={() => {
                      setFocusPos(pos);
                      show(pos);
                    }}
                    onBlur={() => setActive(null)}
                  />
                );
              })}
            </g>
          ))}
        </svg>
      </div>

      <TooltipPrimitive.Root open={!!activeCell}>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Positioner
            anchor={active?.el ?? null}
            side="top"
            sideOffset={6}
            className="isolate z-50"
          >
            <TooltipPrimitive.Popup className="bg-foreground text-background pointer-events-none z-50 grid max-w-xs gap-0.5 rounded-md px-3 py-1.5 text-xs">
              {lines.map((line, index) => (
                <span key={line} className={cn("tabular-nums", index > 0 && "opacity-75")}>
                  {line}
                </span>
              ))}
            </TooltipPrimitive.Popup>
          </TooltipPrimitive.Positioner>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>

      {model.total === 0 && (
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <Sparkles className="size-3.5" />
          {t("noHistory")}
          <Link to="/" className="text-foreground underline-offset-4 hover:underline">
            {t("tryCanvas")}
          </Link>
        </p>
      )}

      <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
        <span>
          {totalLabel}
          <b className="text-foreground font-semibold">{model.total.toLocaleString()}</b>
          {t("generationsUnit")}
          {!hourly && t("activeDays", { count: model.activeDays })}
        </span>
        {!intermediate && (
          <span>
            {t("longest", { count: model.longestStreak })}
            {year === null && t("current", { count: model.currentStreak })}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1" aria-hidden>
          {t("less")}
          {[0, 1, 2, 3, 4].map((level) => (
            <span
              key={level}
              className={cn("inline-block size-[11px] rounded-[2px]")}
              style={{ background: `var(--heat-${level})` }}
            />
          ))}
          {t("more")}
        </span>
      </div>
    </div>
  );
}
