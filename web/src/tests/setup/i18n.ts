/**
 * 测试预加载（bunfig.toml 的 [test].preload）：用静态导入的翻译把 i18next 同步初始化成中文，
 * 组件测试照旧按中文文案断言。要测英文时在用例里 i18n.changeLanguage("en-US")，结束后切回中文。
 * 新增命名空间时在这里加上两种语言的导入。
 */
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import enAdmin from "@/locales/en-US/admin.json";
import enAgent from "@/locales/en-US/agent.json";
import enAuth from "@/locales/en-US/auth.json";
import enCanvas from "@/locales/en-US/canvas.json";
import enCollab from "@/locales/en-US/collab.json";
import enCommon from "@/locales/en-US/common.json";
import enDirector from "@/locales/en-US/director.json";
import enEditor from "@/locales/en-US/editor.json";
import enGeneration from "@/locales/en-US/generation.json";
import enHome from "@/locales/en-US/home.json";
import enPresets from "@/locales/en-US/presets.json";
import enProfile from "@/locales/en-US/profile.json";
import enPayment from "@/locales/en-US/payment.json";
import enStoryboard from "@/locales/en-US/storyboard.json";
import enTimeline from "@/locales/en-US/timeline.json";
import zhAdmin from "@/locales/zh-CN/admin.json";
import zhAgent from "@/locales/zh-CN/agent.json";
import zhAuth from "@/locales/zh-CN/auth.json";
import zhCanvas from "@/locales/zh-CN/canvas.json";
import zhCollab from "@/locales/zh-CN/collab.json";
import zhCommon from "@/locales/zh-CN/common.json";
import zhDirector from "@/locales/zh-CN/director.json";
import zhEditor from "@/locales/zh-CN/editor.json";
import zhGeneration from "@/locales/zh-CN/generation.json";
import zhHome from "@/locales/zh-CN/home.json";
import zhPresets from "@/locales/zh-CN/presets.json";
import zhProfile from "@/locales/zh-CN/profile.json";
import zhPayment from "@/locales/zh-CN/payment.json";
import zhStoryboard from "@/locales/zh-CN/storyboard.json";
import zhTimeline from "@/locales/zh-CN/timeline.json";

void i18n.use(initReactI18next).init({
  lng: "zh-CN",
  fallbackLng: "zh-CN",
  supportedLngs: ["zh-CN", "en-US"],
  defaultNS: "common",
  resources: {
    "zh-CN": {
      common: zhCommon,
      auth: zhAuth,
      home: zhHome,
      canvas: zhCanvas,
      editor: zhEditor,
      agent: zhAgent,
      admin: zhAdmin,
      collab: zhCollab,
      director: zhDirector,
      timeline: zhTimeline,
      storyboard: zhStoryboard,
      presets: zhPresets,
      profile: zhProfile,
      payment: zhPayment,
      generation: zhGeneration,
    },
    "en-US": {
      common: enCommon,
      auth: enAuth,
      home: enHome,
      canvas: enCanvas,
      editor: enEditor,
      agent: enAgent,
      admin: enAdmin,
      collab: enCollab,
      director: enDirector,
      timeline: enTimeline,
      storyboard: enStoryboard,
      presets: enPresets,
      profile: enProfile,
      payment: enPayment,
      generation: enGeneration,
    },
  },
  initAsync: false,
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});
