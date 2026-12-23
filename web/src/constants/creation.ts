import i18n from "i18next";
import { Clapperboard, Images, Music, type LucideIcon } from "lucide-react";

import type { GenerateKind } from "@/api/conversation/type";
import type { CreationMode } from "@/types";

/** 创作模式的展示信息 */
export type CreationModeInfo = {
  /** 模式 ID */
  id: GenerateKind;
  /** 按钮和菜单里的名字 */
  label: string;
  /** 菜单里的一句说明 */
  desc: string;
  /** 图标 */
  icon: LucideIcon;
};

/**
 * 输入卡片的创作模式，顺序即菜单顺序，第一个是默认。
 * 生成 tab 只做直接生成；Agent 只在画布里使用，所以这里没有 Agent 模式。
 */
/**
 * 名字和说明用 getter：每次读取时按当前界面语言翻译，切换语言后重新渲染就是新语言。
 * @param id 模式 ID
 * @param icon 图标
 */
const modeInfo = (id: GenerateKind, icon: LucideIcon): CreationModeInfo => ({
  id,
  icon,
  get label() {
    return i18n.t(`home:modes.${id}.label`);
  },
  get desc() {
    return i18n.t(`home:modes.${id}.desc`);
  },
});

export const CREATION_MODES: CreationModeInfo[] = [
  modeInfo("image", Images),
  modeInfo("video", Clapperboard),
  modeInfo("audio", Music),
];

/** 对话记录里模式的短名 */
export const MODE_NAME: Record<CreationMode, string> = {
  agent: "Agent",
  get image() {
    return i18n.t("home:modes.image.label");
  },
  get video() {
    return i18n.t("home:modes.video.label");
  },
  get audio() {
    return i18n.t("home:modes.audio.label");
  },
};

/** 创作页最多摆几张最近画布；所有画布页里排在这个数以内的卡片是「更多」转场的共享元素 */
export const RECENT_CANVAS_LIMIT = 3;
