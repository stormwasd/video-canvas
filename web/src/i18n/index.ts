/**
 * i18next 初始化与切换语言（设计见 docs/design/国际化/国际化.md §6.2–§6.4）。
 *
 * - 翻译文件在 src/locales/<语言>/<命名空间>.json，中文是源语言，英文 key 必须与中文一致（CI 校验）；
 * - 当前语言的全部命名空间在启动时加载；兜底语言（中文）也会加载，英文缺 key 时显示中文；
 * - 当前语言同时写进 i18n/current.ts，请求层和 WebSocket 从那里读。
 */
import i18n, { type BackendModule } from "i18next";
import { initReactI18next } from "react-i18next";

import { setCurrentLocale } from "./current";
import {
  LOCALE_STORAGE_KEY,
  LOCALES,
  reconcileWithServer,
  resolveInitialLocale,
  SOURCE_LOCALE,
  toLocale,
  type Locale,
} from "./locale";

/** 全部命名空间；新增命名空间时在两种语言下各建一个同名 JSON */
export const NAMESPACES = [
  "common",
  "auth",
  "home",
  "canvas",
  "editor",
  "agent",
  "collab",
  "director",
  "timeline",
  "storyboard",
  "presets",
  "generation",
  "admin",
  "profile",
  "payment",
] as const;

export type Namespace = (typeof NAMESPACES)[number];

/** 按需加载翻译文件：Vite 会为每个文件拆一个小包 */
const backend: BackendModule = {
  type: "backend",
  init() {},
  read(language, namespace, callback) {
    import(`../locales/${language}/${namespace}.json`)
      .then((mod: { default: Record<string, unknown> }) => callback(null, mod.default))
      .catch((error: Error) => callback(error, false));
  },
};

/** 读本地手动选择的语言；隐私模式等读不到时当作没选过 */
export function readStoredLocale(): Locale | null {
  try {
    return toLocale(localStorage.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return null;
  }
}

function saveStoredLocale(locale: Locale) {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // 存不了只影响下次打开，不影响这次切换
  }
}

/** 把语言同步到 <html lang>、请求层和 WebSocket */
function applyLocale(locale: Locale) {
  if (typeof document !== "undefined") document.documentElement.lang = locale;
  setCurrentLocale(locale);
}

/**
 * 启动时初始化，要在 React 挂载前 await，首屏就是正确的语言
 * @param languages 浏览器语言（测试用）
 */
export async function initI18n(languages: readonly string[] = browserLanguages()) {
  const locale = resolveInitialLocale(readStoredLocale(), languages);
  await i18n
    .use(backend)
    .use(initReactI18next)
    .init({
      lng: locale,
      fallbackLng: SOURCE_LOCALE,
      supportedLngs: [...LOCALES],
      load: "currentOnly",
      ns: [...NAMESPACES],
      defaultNS: "common",
      // 加载失败重试 1 次，仍失败就用中文兜底，不白屏
      maxRetries: 1,
      interpolation: { escapeValue: false },
      react: { useSuspense: false },
    });
  applyLocale(locale);
}

function browserLanguages(): readonly string[] {
  if (typeof navigator === "undefined") return [];
  return navigator.languages?.length ? navigator.languages : [navigator.language];
}

/** 切换语言时要用到的外部能力，测试里可替换 */
export type SwitchDeps = {
  /** 当前是否登录 */
  loggedIn: () => boolean;
  /** 把语言存到账号（PATCH /me），失败抛错 */
  saveToAccount: (locale: Locale) => Promise<unknown>;
};

/**
 * 用户手动切换语言：立即重渲染（不刷新页面）、记到本地；已登录时在后台同步到账号，失败不提示
 * @param locale 目标语言
 * @param deps 外部能力
 */
export async function switchLocale(locale: Locale, deps: SwitchDeps) {
  await i18n.changeLanguage(locale);
  applyLocale(locale);
  saveStoredLocale(locale);
  if (!deps.loggedIn()) return;
  try {
    await deps.saveToAccount(locale);
  } catch (error) {
    // 本地切换照样有效，下次切换或登录时会再同步
    console.warn("[i18n] 语言没能同步到账号", error);
  }
}

/**
 * 登录后拿到账号资料时对账一次：账号有值以账号为准；账号为空而本地手动选过，就推到账号
 * @param serverLocale GET /me 返回的 locale
 * @param deps 外部能力
 */
export async function syncWithAccount(
  serverLocale: string,
  deps: Pick<SwitchDeps, "saveToAccount">,
) {
  const result = reconcileWithServer(serverLocale, readStoredLocale());
  if (result.use) {
    if (result.use !== i18n.language) {
      await i18n.changeLanguage(result.use);
      applyLocale(result.use);
    }
    if (result.save) saveStoredLocale(result.use);
  }
  if (result.push) {
    try {
      await deps.saveToAccount(result.push);
    } catch (error) {
      console.warn("[i18n] 语言没能同步到账号", error);
    }
  }
}

export { i18n };
