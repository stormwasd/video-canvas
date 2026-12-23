import { describe, expect, test } from "bun:test";

import { formatDuration, formatNumber, formatRelative } from "@/i18n/format";

const now = new Date("2026-12-15T12:00:00Z");
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);

describe("formatRelative：相对时间", () => {
  test("一分钟内显示刚刚 / just now", () => {
    expect(formatRelative(ago(20), "zh-CN", now)).toBe("刚刚");
    expect(formatRelative(ago(20), "en-US", now)).toBe("just now");
  });

  test("分钟、小时、天", () => {
    expect(formatRelative(ago(5 * 60), "zh-CN", now)).toBe("5分钟前");
    expect(formatRelative(ago(5 * 60), "en-US", now)).toBe("5 minutes ago");
    expect(formatRelative(ago(3 * 3600), "zh-CN", now)).toBe("3小时前");
    expect(formatRelative(ago(3 * 3600), "en-US", now)).toBe("3 hours ago");
    expect(formatRelative(ago(2 * 86400), "en-US", now)).toBe("2 days ago");
  });

  test("单数用 1 minute / 1 hour", () => {
    expect(formatRelative(ago(60), "en-US", now)).toBe("1 minute ago");
    expect(formatRelative(ago(3600), "en-US", now)).toBe("1 hour ago");
  });
});

describe("formatNumber", () => {
  test("千分位", () => {
    expect(formatNumber(1234567, "zh-CN")).toBe("1,234,567");
    expect(formatNumber(1234567, "en-US")).toBe("1,234,567");
  });
});

describe("formatDuration：秒数转时长", () => {
  test("不足一分钟只显示秒", () => {
    expect(formatDuration(42, "zh-CN")).toBe("42秒");
    expect(formatDuration(42, "en-US")).toBe("42s");
  });

  test("超过一分钟显示分秒，秒补零", () => {
    expect(formatDuration(125, "zh-CN")).toBe("2分05秒");
    expect(formatDuration(125, "en-US")).toBe("2m 05s");
  });
});
