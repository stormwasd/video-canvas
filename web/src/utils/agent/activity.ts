import i18n from "i18next";

import { toolVerb } from "@/constants/agent";

import type { TimelineItem, ToolCall } from "./timeline";

type Activity = Pick<
  Extract<TimelineItem, { type: "activity" }>,
  "tools" | "status" | "startedAt" | "endedAt"
>;

/** 动作图标的键：组件按它取 lucide 图标；不认识的动作用 other。也是兜底短语的 key（activity.phrase.<键>） */
export type VerbIcon =
  | "read"
  | "edit"
  | "arrange"
  | "delete"
  | "look"
  | "plan"
  | "ask"
  | "models"
  | "generate"
  | "task"
  | "skill"
  | "script"
  | "video"
  | "frame"
  | "search"
  | "web"
  | "other";

/**
 * 后端下发的动词 → 动作键。动词是后端 tool_registry 与 codemode 发来的协议值（目前固定是中文），
 * 只用来识别动作，不直接当界面文案；界面上显示的动词仍走 toolVerb。
 * i18n-ignore: 键是后端协议值，不是界面文案
 */
const BACKEND_VERB_IDS: Record<string, VerbIcon> = {
  读取: "read",
  修改: "edit",
  整理: "arrange",
  删除: "delete",
  看图: "look",
  计划: "plan",
  提问: "ask",
  查模型: "models",
  生成: "generate",
  查任务: "task",
  技能: "skill",
  脚本: "script",
  看视频: "video",
  截帧: "frame",
  搜索: "search",
  读网页: "web",
};

/** 后端没下发动词时，按工具名识别动作（和 constants/agent 的本地动词对应） */
const TOOL_VERB_IDS: Record<string, VerbIcon> = {
  canvas_get_state: "read",
  canvas_apply_ops: "edit",
  canvas_arrange: "arrange",
  canvas_delete: "delete",
  canvas_inspect_image: "look",
  plan_update: "plan",
  ask_user: "ask",
  model_list: "models",
  generate_media: "generate",
  task_get: "task",
  skill_search: "skill",
  skill_read: "skill",
  canvas_inspect_video: "video",
  canvas_capture_frame: "frame",
  web_search: "search",
  web_fetch: "web",
  codemode: "script",
  drama_read: "read",
  drama_update_outline: "edit",
  drama_update_episode: "edit",
  drama_update_segment: "edit",
  drama_run_job: "generate",
};

/**
 * 后台助手工具：兜底短语按工具名单独给（activity.adminPhrase.<工具名>）。
 * 后台工具和画布工具共用「读取」「修改」等动词（图标照用），但短语不能说成「读取了画布」「修改了画布」
 */
const ADMIN_PHRASE_TOOLS = [
  "admin_query",
  "admin_get_resource",
  "admin_list_models",
  "admin_get_model",
  "admin_list_channels",
  "admin_get_pricing_settings",
  "admin_quote_preview",
  "admin_propose_changes",
  "admin_list_plugins",
  "admin_get_plugin",
  "admin_plugin_check",
  "admin_request_secret",
  "admin_test_run",
] as const;

type AdminPhraseTool = (typeof ADMIN_PHRASE_TOOLS)[number];

const isAdminPhraseTool = (name: string): name is AdminPhraseTool =>
  (ADMIN_PHRASE_TOOLS as readonly string[]).includes(name);

/** 主图标的优先级：一段里有多种动作时，取排在最前面的那种（改动和产出比查看更重要） */
const VERB_PRIORITY: VerbIcon[] = [
  "generate",
  "delete",
  "edit",
  "frame",
  "arrange",
  "video",
  "look",
  "search",
  "web",
  "script",
  "ask",
  "plan",
  "skill",
  "models",
  "task",
  "read",
];

/** 短语最多写几种动作，再多折成「等 N 项」 */
const PHRASE_KINDS = 3;

type ToolRef = Pick<ToolCall, "name" | "verb" | "label">;

/**
 * 一次工具调用属于哪种动作：后端下发了动词就按动词认，否则按工具名认；都认不出返回 undefined
 * @param tool 工具调用
 */
function verbIdOf(tool: ToolRef): VerbIcon | undefined {
  if (tool.verb) return BACKEND_VERB_IDS[tool.verb];
  return TOOL_VERB_IDS[tool.name] ?? (tool.label ? BACKEND_VERB_IDS[tool.label] : undefined);
}

/**
 * 一次工具调用的兜底动作短语（当前界面语言）
 * @param tool 工具调用
 */
function phraseOfTool(tool: ToolRef) {
  if (isAdminPhraseTool(tool.name)) return i18n.t(`agent:activity.adminPhrase.${tool.name}`);
  const id = verbIdOf(tool);
  if (id && id !== "other") return i18n.t(`agent:activity.phrase.${id}`);
  return i18n.t("agent:activity.phrase.unknown", {
    verb: toolVerb(tool.name, tool.verb, tool.label),
  });
}

/**
 * 兜底动作短语：按动作首次出现的顺序，同一动作多次写「N 次」；超过 3 种动作只写前 3 种加「等 N 项」（N 是动作种类数）。
 * 动作的说法：后台助手工具按工具名，其余按动作键。
 * 如「读取了画布、搜索了网页 2 次、修改了画布」。
 * @param tools 这一段的工具调用
 */
function phraseOf(tools: ToolRef[]) {
  const counts = new Map<string, number>();
  for (const t of tools) {
    const phrase = phraseOfTool(t);
    counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
  }
  const parts = [...counts].map(([phrase, count]) =>
    count > 1 ? i18n.t("agent:activity.repeated", { phrase, count }) : phrase,
  );
  const separator = i18n.t("agent:activity.separator");
  const text =
    parts.length > PHRASE_KINDS
      ? i18n.t("agent:activity.andMore", {
          list: parts.slice(0, PHRASE_KINDS).join(separator),
          count: parts.length,
        })
      : parts.join(separator);
  // 英文短语是小写的动词短语，句首大写；中文没有大小写，不受影响
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * 活动行收起后的摘要（设计稿 6.12 与「Agent聊天框改进」6.2）：
 * icon 是这一段的主图标（优先级最高的动作）；phrase 是兜底动作短语，模型的说明到达前显示它；
 * verbs 是按动词首次出现的顺序计数的图标串，text 是文字版（给读屏和 tooltip 用，如「已处理 69s · 计划 2 · 读取 1」）。
 */
export function activitySummary(item: Activity) {
  const counts = new Map<string, { icon: VerbIcon; count: number }>();
  for (const t of item.tools) {
    const verb = toolVerb(t.name, t.verb, t.label);
    const entry = counts.get(verb);
    if (entry) entry.count += 1;
    else counts.set(verb, { icon: verbIdOf(t) ?? "other", count: 1 });
  }
  const verbs = [...counts].map(([verb, { icon, count }]) => ({ verb, icon, count }));
  const seconds =
    item.startedAt !== null && item.endedAt !== null
      ? Math.max(1, Math.round((item.endedAt - item.startedAt) / 1000))
      : null;
  const head =
    item.status === "aborted"
      ? i18n.t("agent:activity.aborted")
      : seconds
        ? i18n.t("agent:activity.processedFor", { seconds })
        : i18n.t("agent:activity.processed");
  const text = [head, ...verbs.map((v) => `${v.verb} ${v.count}`)].join(" · ");
  const icons = new Set(verbs.map((v) => v.icon));
  const icon: VerbIcon = VERB_PRIORITY.find((v) => icons.has(v)) ?? verbs[0]?.icon ?? "other";
  return {
    seconds,
    verbs,
    text,
    icon,
    phrase: phraseOf(item.tools),
  };
}

/** 一次工具调用的动作图标键：和活动行摘要用同一套识别规则 */
export function toolIcon(tool: ToolRef): VerbIcon {
  return verbIdOf(tool) ?? "other";
}

/** 耗时的显示：60 秒以内写「12s」，再长写「1m 12s」 */
export function formatSeconds(seconds: number) {
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
}
