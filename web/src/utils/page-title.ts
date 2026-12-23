import i18n from "i18next";

import { findNav } from "@/pages/admin/admin-nav";

/**
 * 拼浏览器标签页标题：各段用「 - 」连接，末尾固定是应用名，空段忽略
 * @param parts 从具体到概括的各段，如 ["模型渠道", "后台管理"]
 * @returns 如「模型渠道 - 后台管理 - 连镜」
 */
export function formatPageTitle(...parts: (string | null | undefined)[]): string {
  // 应用名（连镜 / Kule）固定在末尾
  return [...parts.map((part) => part?.trim()), i18n.t("common:brand.name")]
    .filter(Boolean)
    .join(" - ");
}

/**
 * 后台页面的标题：当前页名称 + 后台管理
 * @param pathname 当前路径，如 /admin/ai/channels
 */
export function adminPageTitle(pathname: string): string {
  const label = findNav(pathname)?.item.label;
  return formatPageTitle(label && i18n.t(`admin:nav.${label}`), i18n.t("common:pageTitle.admin"));
}

/**
 * 画布页的标题：画布名称；没起名时用「未命名画布」
 * @param title 画布名称
 * @param prefix 状态前缀（如「⏸ 待批准 · 」），没有为空串
 */
export function canvasPageTitle(title: string, prefix = ""): string {
  return prefix + formatPageTitle(title.trim() || i18n.t("common:pageTitle.untitledCanvas"));
}

/** 首页外壳下有自己名称的一级页面，首页（创作页）只显示应用名 */
const HOME_SECTIONS = [
  "canvases",
  "assets",
  "profile",
  "conversations",
  "drama",
  "marketing",
] as const;

type HomeSection = (typeof HOME_SECTIONS)[number];

const isHomeSection = (value: string): value is HomeSection =>
  (HOME_SECTIONS as readonly string[]).includes(value);

/**
 * 首页外壳内页面的标题
 * @param pathname 当前路径
 */
export function homePageTitle(pathname: string): string {
  const section = pathname.split("/")[1] ?? "";
  return formatPageTitle(
    isHomeSection(section) ? i18n.t(`common:pageTitle.sections.${section}`) : undefined,
  );
}
