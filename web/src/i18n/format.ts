/**
 * 按界面语言格式化日期、相对时间、数字和时长。界面上的这类值统一走这里，不要在文案里手拼「分钟前」「10月9日」。
 */
import type { Locale } from "./locale";

/**
 * 格式化日期时间
 * @param value 时间
 * @param locale 界面语言
 * @param options Intl.DateTimeFormat 选项，默认显示年月日和时分
 */
export function formatDate(
  value: Date | string | number,
  locale: Locale,
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" },
): string {
  return new Intl.DateTimeFormat(locale, options).format(new Date(value));
}

/**
 * 相对时间：一分钟内是「刚刚 / just now」，之后按分钟、小时、天
 * @param value 过去的某个时间
 * @param locale 界面语言
 * @param now 当前时间（测试用）
 */
export function formatRelative(
  value: Date | string | number,
  locale: Locale,
  now = new Date(),
): string {
  const seconds = Math.round((now.getTime() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return locale === "zh-CN" ? "刚刚" : "just now";
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "always" });
  if (seconds < 3600) return compact(rtf.format(-Math.floor(seconds / 60), "minute"), locale);
  if (seconds < 86400) return compact(rtf.format(-Math.floor(seconds / 3600), "hour"), locale);
  return compact(rtf.format(-Math.floor(seconds / 86400), "day"), locale);
}

/** 中文的 Intl 输出是「5 分钟前」，项目里一直写「5分钟前」，去掉数字和单位之间的空格 */
function compact(text: string, locale: Locale): string {
  return locale === "zh-CN" ? text.replace(/(\d)\s+/g, "$1") : text;
}

/**
 * 格式化数字（千分位）
 * @param value 数字
 * @param locale 界面语言
 * @param options Intl.NumberFormat 选项
 */
export function formatNumber(
  value: number,
  locale: Locale,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(locale, options).format(value);
}

/**
 * 秒数转时长：不足一分钟「42秒 / 42s」，否则「2分05秒 / 2m 05s」
 * @param totalSeconds 秒数
 * @param locale 界面语言
 */
export function formatDuration(totalSeconds: number, locale: Locale): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(s / 60);
  const seconds = s % 60;
  if (minutes === 0) return locale === "zh-CN" ? `${seconds}秒` : `${seconds}s`;
  const ss = String(seconds).padStart(2, "0");
  return locale === "zh-CN" ? `${minutes}分${ss}秒` : `${minutes}m ${ss}s`;
}
