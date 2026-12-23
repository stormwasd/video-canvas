/**
 * 界面语言的判定规则（设计见 docs/design/国际化/国际化.md §6.2）。
 * 这里只有纯函数，读写 localStorage 和切换 i18next 在 i18n/index.ts。
 */

/** 支持的界面语言 */
export const LOCALES = ["zh-CN", "en-US"] as const;

export type Locale = (typeof LOCALES)[number];

/** 源语言，也是翻译缺失时的兜底 */
export const SOURCE_LOCALE: Locale = "zh-CN";

/** 用户手动选择的语言存在这个 localStorage 键里；浏览器检测出的语言不落盘 */
export const LOCALE_STORAGE_KEY = "vc.locale";

/**
 * 把任意值收窄成支持的语言
 * @param value 待检查的值
 * @returns 支持的语言，否则 null
 */
export function toLocale(value: unknown): Locale | null {
  return LOCALES.includes(value as Locale) ? (value as Locale) : null;
}

/**
 * 按浏览器语言判定：有 zh* 用简体中文，其他一律英文
 * @param languages navigator.languages
 */
export function detectLocale(languages: readonly string[]): Locale {
  return languages.some((lang) => /^zh\b/i.test(lang)) ? "zh-CN" : "en-US";
}

/**
 * 启动时的语言：本地有手动选择就用它，否则按浏览器判定
 * @param stored localStorage 里的值
 * @param languages navigator.languages
 */
export function resolveInitialLocale(stored: string | null, languages: readonly string[]): Locale {
  return toLocale(stored) ?? detectLocale(languages);
}

/** 登录后对账的结果 */
export type Reconcile = {
  /** 要切换到的语言；null 表示保持当前 */
  use: Locale | null;
  /** 是否把 use 写回 localStorage */
  save: boolean;
  /** 要推到账号（PATCH /me）的语言；null 表示不推 */
  push: Locale | null;
};

/**
 * 登录后和账号里的语言对账：账号有值以账号为准；账号为空而本地手动选过，就把本地选择推上去；都没有就什么都不做
 * @param serverLocale GET /me 返回的 locale，空串表示没选过
 * @param stored 本地手动选择的语言
 */
export function reconcileWithServer(serverLocale: string, stored: Locale | null): Reconcile {
  const server = toLocale(serverLocale);
  if (server) return { use: server, save: true, push: null };
  return { use: null, save: false, push: stored };
}
