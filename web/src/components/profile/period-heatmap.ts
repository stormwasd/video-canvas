import i18n from "i18next";
import type { ActivityBucket, ActivityPeriod, ActivityPeriodDto } from "@/api/me/type";

import {
  buildHeatmap,
  heatLevels,
  formatHeatDate,
  weekdayLabel,
  fullWeekdayLabel,
  type HeatCell,
  type HeatmapModel,
} from "./heatmap";

const datePart = (stamp: string) => stamp.slice(0, 10);
const clockPart = (stamp: string) => stamp.slice(11, 16);
const midnight = (stamp: string) => /T00:00:00(?:\.0+)?(?:Z|[+-])/.test(stamp);
const detailClock = (stamp: string) => {
  const clock = stamp.slice(11).replace(/(?:Z|[+-]\d{2}:\d{2})$/, "");
  if (clock.slice(6, 8) !== "00") return clock.slice(0, 8);
  return /[1-9]/.test(clock.slice(9)) ? clock.replace(/0+$/, "") : clockPart(stamp);
};
const weekday = (stamp: string) => new Date(`${datePart(stamp)}T00:00:00Z`).getUTCDay();
const offset = (stamp: string) => (stamp.endsWith("Z") ? "+00:00" : stamp.slice(-6));

export function formatActivityRange(start: string, end: string) {
  const stamp = (value: string) => `${datePart(value)} ${detailClock(value)}`;
  const differentOffsets = offset(start) !== offset(end);
  return differentOffsets
    ? i18n.t("profile:range", {
        start: `${stamp(start)} (${offset(start)})`,
        end: `${stamp(end)} (${offset(end)})`,
      })
    : i18n.t("profile:range", { start: stamp(start), end: stamp(end) });
}

export function nextActivityBucket(selected: number | null, clicked: number) {
  return selected === clicked ? null : clicked;
}

export const isActivityStrip = (period: ActivityPeriod) =>
  period === "today" || period === "24h" || period === "week";

function bucketLabel(bucket: ActivityBucket, hourly: boolean, repeated: boolean, lng?: string) {
  const date = formatHeatDate(datePart(bucket.start), lng);
  const differentOffsets = offset(bucket.start) !== offset(bucket.end);
  const sameDate = datePart(bucket.start) === datePart(bucket.end);
  if (!hourly && midnight(bucket.start) && midnight(bucket.end) && !sameDate) {
    return `${date} ${fullWeekdayLabel(weekday(bucket.start), lng)}`;
  }
  const withOffset = repeated || differentOffsets;
  const from = `${detailClock(bucket.start)}${withOffset ? ` (${offset(bucket.start)})` : ""}`;
  const endAtMidnight = !hourly && midnight(bucket.end) && !sameDate;
  const endDate = sameDate || endAtMidnight ? "" : `${formatHeatDate(datePart(bucket.end), lng)} `;
  const to = `${endDate}${endAtMidnight ? "24:00" : detailClock(bucket.end)}${withOffset ? ` (${offset(bucket.end)})` : ""}`;
  return `${date} ${i18n.t("profile:range", { start: from, end: to, lng })}`;
}

export function buildPeriodHeatmap(
  data: ActivityPeriodDto,
  period: ActivityPeriod,
  locale?: string,
): HeatmapModel {
  const hourly = period === "today" || period === "24h";
  const seenTimes = new Set<string>();
  const repeatedTimes = new Set<string>();
  for (const bucket of data.buckets) {
    const time = bucket.start.slice(0, 16);
    if (seenTimes.has(time)) repeatedTimes.add(time);
    seenTimes.add(time);
  }
  const level = heatLevels(data.buckets.map((bucket) => bucket.count));
  const cells: HeatCell[] = data.buckets.map((bucket, index) => ({
    date: datePart(bucket.start),
    row: 0,
    col: index,
    count: bucket.count,
    level: level(bucket.count),
    day: { ...bucket, date: datePart(bucket.start) },
    bucket: {
      index,
      label: bucketLabel(bucket, hourly, repeatedTimes.has(bucket.start.slice(0, 16)), locale),
      credits: bucket.credits,
    },
  }));
  if (isActivityStrip(period)) {
    const months = data.buckets.flatMap((bucket, col) =>
      !hourly || col % 6 === 0
        ? [
            {
              col,
              label: hourly ? clockPart(bucket.start) : weekdayLabel(weekday(bucket.start), locale),
            },
          ]
        : [],
    );
    return {
      columns: cells.map((cell) => [cell]),
      months,
      total: cells.reduce((sum, cell) => sum + cell.count, 0),
      activeDays: cells.filter((cell) => cell.count > 0).length,
      longestStreak: 0,
      currentStreak: 0,
      lastCell: cells.at(-1) ?? null,
    };
  }
  const byDate = new Map(cells.map((cell) => [cell.date, cell.bucket]));
  const calendar = buildHeatmap({
    start: cells[0]?.date ?? datePart(data.start),
    end: cells.at(-1)?.date ?? "0001-01-01",
    locale,
    days: cells.flatMap((cell) => (cell.day ? [cell.day] : [])),
  });
  for (const column of calendar.columns) {
    for (const cell of column) {
      if (cell) cell.bucket = byDate.get(cell.date);
    }
  }
  if (period === "month" || period === "30d") {
    calendar.months = calendar.columns.flatMap((column, col) => {
      const first = column.find((cell) => cell !== null);
      return first ? [{ col, label: String(Number(first.date.slice(-2))) }] : [];
    });
  }
  return calendar;
}
