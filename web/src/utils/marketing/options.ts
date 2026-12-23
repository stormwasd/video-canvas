import i18n from "i18next";

import type {
  AngleOption,
  MarketingAngle,
  MarketingStep,
  PlatformOption,
  ProductRole,
} from "@/api/marketing/type";

/**
 * 投放平台预设的兜底：/marketing/options 没回来（接口失败、后端还没上线）时生成框照样能用。
 * 取值与设计 §6.5 一致，以后端返回为准。
 */
export const DEFAULT_PLATFORMS: PlatformOption[] = [
  {
    key: "douyin",
    get name() {
      return i18n.t("home:marketingPage.platformDouyin");
    },
    aspectRatio: "9:16",
    language: "zh",
    get style() {
      return i18n.t("home:marketingPage.platformDouyinStyle");
    },
  },
  {
    key: "xhs",
    get name() {
      return i18n.t("home:marketingPage.platformXhs");
    },
    aspectRatio: "3:4",
    language: "zh",
    get style() {
      return i18n.t("home:marketingPage.platformXhsStyle");
    },
  },
  {
    key: "tmall",
    get name() {
      return i18n.t("home:marketingPage.platformTmall");
    },
    aspectRatio: "3:4",
    language: "zh",
    get style() {
      return i18n.t("home:marketingPage.platformTmallStyle");
    },
  },
  {
    key: "tiktok",
    name: "TikTok",
    aspectRatio: "9:16",
    language: "en",
    get style() {
      return i18n.t("home:marketingPage.platformTiktokStyle");
    },
  },
  {
    key: "reels",
    name: "Instagram Reels",
    aspectRatio: "9:16",
    language: "en",
    get style() {
      return i18n.t("home:marketingPage.platformReelsStyle");
    },
  },
  {
    key: "generic",
    get name() {
      return i18n.t("home:marketingPage.platformGeneric");
    },
    aspectRatio: "9:16",
    language: "zh",
    style: "",
  },
];

/** 内置创意角度的兜底，同上 */
export const DEFAULT_ANGLES: AngleOption[] = [
  {
    key: "pain",
    get name() {
      return i18n.t("home:marketingPage.anglePain");
    },
    get desc() {
      return i18n.t("home:marketingPage.anglePainDesc");
    },
  },
  {
    key: "feature",
    get name() {
      return i18n.t("home:marketingPage.angleFeature");
    },
    get desc() {
      return i18n.t("home:marketingPage.angleFeatureDesc");
    },
  },
  {
    key: "lifestyle",
    get name() {
      return i18n.t("home:marketingPage.angleLifestyle");
    },
    get desc() {
      return i18n.t("home:marketingPage.angleLifestyleDesc");
    },
  },
  {
    key: "compare",
    get name() {
      return i18n.t("home:marketingPage.angleCompare");
    },
    get desc() {
      return i18n.t("home:marketingPage.angleCompareDesc");
    },
  },
  {
    key: "unbox",
    get name() {
      return i18n.t("home:marketingPage.angleUnbox");
    },
    get desc() {
      return i18n.t("home:marketingPage.angleUnboxDesc");
    },
  },
  {
    key: "mood",
    get name() {
      return i18n.t("home:marketingPage.angleMood");
    },
    get desc() {
      return i18n.t("home:marketingPage.angleMoodDesc");
    },
  },
];

/** 角度的展示名；跟拍脚本的角度固定为 follow */
export function angleName(key: MarketingAngle | "follow", angles: AngleOption[]): string {
  if (key === "follow") return i18n.t("home:marketingPage.angleFollow");
  return angles.find((item) => item.key === key)?.name ?? key;
}

/** 环节的短名（环节进度条的小标签） */
export const STEP_NAME: Record<MarketingStep, string> = {
  get facts() {
    return i18n.t("home:marketingPage.stepFacts");
  },
  get reverse() {
    return i18n.t("home:marketingPage.stepReverse");
  },
  get follow() {
    return i18n.t("home:marketingPage.angleFollow");
  },
  get create() {
    return i18n.t("home:marketingPage.stepCreate");
  },
};

/** 商品出现方式的展示名 */
export const PRODUCT_ROLE_NAME: Record<ProductRole, string> = {
  get none() {
    return i18n.t("home:marketingPage.productNone");
  },
  get dynamic() {
    return i18n.t("home:marketingPage.productDynamic");
  },
  get hero_real() {
    return i18n.t("home:marketingPage.productHero");
  },
  get package_text() {
    return i18n.t("home:marketingPage.productPackage");
  },
};

/** 平台图标：用 lucide 图标名映射在组件里做，这里只放展示名 */
export const platformName = (key: string, platforms: PlatformOption[]): string =>
  platforms.find((item) => item.key === key)?.name ?? key;
