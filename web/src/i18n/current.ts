/**
 * 当前界面语言的单一来源：请求层（Accept-Language）、WebSocket（?lang=）都从这里读，不直接依赖 i18next。
 * 由 i18n/index.ts 在启动和切换语言时写入。
 */
import { SOURCE_LOCALE, type Locale } from "./locale";

let current: Locale = SOURCE_LOCALE;
const listeners = new Set<(locale: Locale) => void>();

/** 当前界面语言 */
export function getCurrentLocale(): Locale {
  return current;
}

/**
 * 写入当前界面语言；有变化时通知订阅者
 * @param locale 新语言
 */
export function setCurrentLocale(locale: Locale) {
  if (locale === current) return;
  current = locale;
  for (const fn of listeners) fn(locale);
}

/**
 * 订阅语言变化（比如 WebSocket 按新语言重连）
 * @param fn 回调
 * @returns 取消订阅
 */
export function onLocaleChange(fn: (locale: Locale) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
