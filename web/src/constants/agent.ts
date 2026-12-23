import i18n from "i18next";

import type { AgentMode } from "@/api/agent/type";

/**
 * 助手的名字：画布、短剧、后台是同一个助手，按所在位置拿到不同的工具。
 * 和后端提示词（backend/internal/agent/prompts 的 system.md、admin.md）里的自称一致。
 * 界面上显示请用 t("common:brand.agent")（英文是 Kule Agent）；这个常量只留给还没迁移的旧引用。
 */
// i18n-ignore: 后端提示词里的自称，界面显示走 common:brand.agent
export const ASSISTANT_NAME = "小镜";

/** 任务模式的展示信息 */
type AgentModeInfo = { value: AgentMode; label: string; hint: string };

/**
 * 名称和说明用 getter：每次读取时按当前界面语言翻译
 * @param value 模式
 */
const modeInfo = (value: AgentMode): AgentModeInfo => ({
  value,
  get label() {
    return i18n.t(`agent:modes.${value}.label`);
  },
  get hint() {
    return i18n.t(`agent:modes.${value}.hint`);
  },
});

/** 任务模式：名称、一句说明（模式下拉里显示） */
export const AGENT_MODES: ReadonlyArray<AgentModeInfo> = [
  modeInfo("all"),
  modeInfo("script"),
  modeInfo("storyboard"),
  modeInfo("prompt"),
];

/** 前端认识的工具：显示名和短动词在 agent 命名空间的 tools.<name> 下 */
const KNOWN_TOOLS = [
  "canvas_get_state",
  "canvas_apply_ops",
  "canvas_arrange",
  "canvas_delete",
  "canvas_inspect_image",
  "plan_update",
  "show_card",
  "ask_user",
  "model_list",
  "generate_media",
  "task_get",
  "skill_search",
  "skill_read",
  "canvas_inspect_video",
  "canvas_capture_frame",
  "web_search",
  "web_fetch",
  "codemode",
  "drama_read",
  "drama_update_outline",
  "drama_update_episode",
  "drama_update_segment",
  "drama_run_job",
] as const;

type KnownTool = (typeof KNOWN_TOOLS)[number];

/**
 * 按工具名翻译的只读表：每个工具一个 getter，读取时按当前界面语言翻译
 * @param field 取 label 还是 verb
 */
function toolTable(field: "label" | "verb"): Record<string, string> {
  const table: Record<string, string> = {};
  for (const name of KNOWN_TOOLS) {
    Object.defineProperty(table, name, {
      enumerable: true,
      get: () => i18n.t(`agent:tools.${name satisfies KnownTool}.${field}`),
    });
  }
  return table;
}

/** 工具的显示名，工具行显示用；不认识的工具显示原名 */
export const TOOL_LABELS: Record<string, string> = toolTable("label");

/** 工具的短动词：活动块收起后的摘要按它计数，如「读取 2 · 修改 3」 */
export const TOOL_VERBS: Record<string, string> = toolTable("verb");

/** 工具的显示名：后端随事件下发的优先（新工具不用改前端），其次本地常量，都没有就显示原名 */
export const toolLabel = (name: string, label?: string) => label || TOOL_LABELS[name] || name;

/** 工具的短动词：下发的动词 > 本地动词 > 下发的名称 > 本地名称 > 原名 */
export const toolVerb = (name: string, verb?: string, label?: string) =>
  verb || TOOL_VERBS[name] || label || TOOL_LABELS[name] || name;

/** 本地有兜底文字的运行状态 */
const RUN_STATUSES = [
  "failed",
  "timeout",
  "interrupted",
  "budget_exhausted",
  "step_limit",
  "canceled",
  "expired",
] as const;

type LocalRunStatus = (typeof RUN_STATUSES)[number];

const isLocalRunStatus = (status: string): status is LocalRunStatus =>
  (RUN_STATUSES as readonly string[]).includes(status);

/**
 * 运行状态给用户看的话（只列需要在消息流里提示的）。
 * 现在由后端随 run.status 事件下发 title 和 hint，这份只给没带文字的旧事件兜底；新增状态不用加在这里。
 * @param status 运行状态
 * @returns 当前界面语言的标题和提示；本地没有这个状态时返回 undefined
 */
function localRunStatusText(status: string) {
  if (!isLocalRunStatus(status)) return undefined;
  return {
    title: i18n.t(`agent:runStatus.${status}.title`),
    hint: i18n.t(`agent:runStatus.${status}.hint`),
  };
}

/** 运行状态的标题和提示：后端下发的优先；只下发了标题时提示退回本地的；都没有返回 undefined */
export const runStatusText = (status: string, title?: string, hint?: string) => {
  const local = localRunStatusText(status);
  return title ? { title, hint: hint || local?.hint || "" } : local;
};
