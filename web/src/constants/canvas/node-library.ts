import i18n from "i18next";
import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Scissors,
  Clapperboard,
  GalleryHorizontalEnd,
  Image,
  Music,
  Type,
  UserRound,
  Video,
} from "lucide-react";

import {
  AudioPlaceholderIcon,
  CharacterPlaceholderIcon,
  DirectorPlaceholderIcon,
  ImagePlaceholderIcon,
  StoryboardPlaceholderIcon,
  TextPlaceholderIcon,
  VideoPlaceholderIcon,
} from "@/components/canvas";

/** 节点种类条目的形状约束；kind 交给 NODE_LIBRARY 收窄成字面量 */
type NodeKindEntry = {
  /** 种类标识 */
  kind: string;
  /** 菜单项文字 */
  label: string;
  /** 说明 */
  description: string;
  /** 提示词输入框在空着时的提示 */
  placeholder: string;
  /** 节点图标 */
  icon: LucideIcon;
  /** 空状态占位框里的大图标 */
  placeholderIcon: ComponentType<{ className?: string }>;
};

/**
 * 一种节点的条目：名字、说明、占位提示用 getter，每次读取时按当前界面语言翻译（见 constants/creation.ts）。
 * @param kind 种类标识，也是翻译 key 的一段（canvas:nodeLibrary.<kind>.*）
 * @param icon 节点图标
 * @param placeholderIcon 空状态占位框里的大图标
 */
const nodeKind = <K extends string>(
  kind: K,
  icon: LucideIcon,
  placeholderIcon: ComponentType<{ className?: string }>,
) => ({
  kind,
  icon,
  placeholderIcon,
  get label(): string {
    return i18n.t(`canvas:nodeLibrary.${kind as NodeKindKey}.label`);
  },
  get description(): string {
    return i18n.t(`canvas:addNodeMenu.items.${kind as NodeKindKey}.description`);
  },
  get placeholder(): string {
    const key = kind as NodeKindKey;
    if (key === "image" || key === "video" || key === "audio" || key === "character") {
      return i18n.t(`canvas:nodeLibrary.${key}.placeholder`);
    }
    return i18n.t("canvas:mediaNode.promptFallback");
  },
});

/** 翻译文件里有条目的节点种类 */
type NodeKindKey =
  | "script"
  | "image"
  | "video"
  | "audio"
  | "director"
  | "character"
  | "storyboard"
  | "cut";

/**
 * 节点种类清单，也是 NodeKind 的唯一真源。
 * 加一种节点只改这里（和翻译文件），类型和连接规则都会跟着报错提醒补全。
 */
export const NODE_LIBRARY = [
  nodeKind("script", Type, TextPlaceholderIcon),
  nodeKind("image", Image, ImagePlaceholderIcon),
  nodeKind("video", Video, VideoPlaceholderIcon),
  nodeKind("audio", Music, AudioPlaceholderIcon),
  nodeKind("director", Clapperboard, DirectorPlaceholderIcon),
  nodeKind("character", UserRound, CharacterPlaceholderIcon),
  nodeKind("storyboard", GalleryHorizontalEnd, StoryboardPlaceholderIcon),
  nodeKind("cut", Scissors, Scissors),
] as const satisfies readonly NodeKindEntry[];

/** 节点种类，从 NODE_LIBRARY 推导，不手写以免和清单漂移 */
export type NodeKind = (typeof NODE_LIBRARY)[number]["kind"];

/** 节点种类的静态描述 */
export type NodeKindMeta = (typeof NODE_LIBRARY)[number];

/** 按种类查静态描述 */
export const NODE_META = new Map<NodeKind, NodeKindMeta>(
  NODE_LIBRARY.map((item) => [item.kind, item]),
);

/**
 * 「添加节点」菜单的一项，标题和说明用 getter 按当前界面语言翻译
 * @param kind 节点种类
 */
const addNodeEntry = (kind: NodeKind): { kind: NodeKind; title: string; description: string } => ({
  kind,
  get title() {
    return i18n.t(`canvas:addNodeMenu.items.${kind}.title`);
  },
  get description() {
    return i18n.t(`canvas:addNodeMenu.items.${kind}.description`);
  },
});

/** 「添加节点」菜单里的顺序和说法（设计稿 docs/design/画布UI设计 原型）：常用的生成节点排前面 */
export const ADD_NODE_MENU: { kind: NodeKind; title: string; description: string }[] = [
  addNodeEntry("image"),
  addNodeEntry("video"),
  addNodeEntry("script"),
  addNodeEntry("audio"),
  addNodeEntry("director"),
  addNodeEntry("character"),
  addNodeEntry("storyboard"),
  addNodeEntry("cut"),
];
