import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { patchMeLocale } from "@/api/me";
import { getToken } from "@/utils/storage/token";

import { switchLocale } from "./index";
import { SOURCE_LOCALE, toLocale, type Locale } from "./locale";

/** 语言选项的名称，各用自己的语言写，不随界面语言翻译：看不懂当前语言的人也能找到自己的语言 */
export const LOCALE_NAMES: Record<Locale, string> = {
  "zh-CN": "简体中文",
  "en-US": "English",
};

/** 切换语言时同步到账号用的接口 */
const deps = { loggedIn: () => !!getToken(), saveToAccount: patchMeLocale };

/**
 * 当前界面语言与切换函数。切换立即生效、不刷新页面；已登录时后台同步到账号，失败不提示
 * @returns locale 当前语言；setLocale 切换
 */
export function useLocale() {
  const { i18n } = useTranslation();
  const locale = toLocale(i18n.resolvedLanguage ?? i18n.language) ?? SOURCE_LOCALE;
  const setLocale = useCallback((next: Locale) => void switchLocale(next, deps), []);
  return { locale, setLocale };
}
