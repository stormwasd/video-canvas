import { findPreset } from "@/constants/presets";
import { expandPrompt, formatPromptPreset, parsePrompt } from "@/utils/canvas/prompt-tokens";
import { toAssetNumber, type IncomingLink } from "@/utils/tasks/capabilities";

import { BOARD_RATIO, boardLayout } from "./board";
import { h3TailFrameLines } from "./tail-frame";
import type { RefView, SegmentPlan } from "./segment-input";

/**
 * MiniMax H3 的提示词写法（官方 h3-prompt-writing：MiniMax-AI/MiniMax-H3 skills/h3-prompt-writing）。
 * 带参考素材时 H3 走全参考模式（Ref2VA），要六段式：subject_definitions → summary → retention_analysis →
 * detailed_description → overall_soundscape → non_diegetic_music，参考内容用 <Subject N> 定义并写明来自哪张 <Picture N>；
 * 一个参考素材都没有时走文生模式，三字段 integrated_multimodal_description / overall_soundscape / non_diegetic_music。
 *
 * 转写稿（后端 adapt_h3.md）只写 <Subject N>，参考来源保留 `@[名](节点id)`：素材编号要到提交时才知道
 * （故事板占不占第一张、角色补充图几张、超没超上限），由这里按实际上传顺序填成 <Picture N> / <Audio N>，
 * 并补上故事板和角色音色的定义行。
 */

/** 转写稿是哪种 H3 写法：reference 全参考六段 / text 文生三字段；都不是（如 Seedance 原稿）为 null */
export type H3Form = "reference" | "text";

/** 全参考写法的六段，顺序固定 */
const SECTIONS = [
  "subject_definitions",
  "summary",
  "retention_analysis",
  "detailed_description",
  "overall_soundscape",
  "non_diegetic_music",
] as const;

const SECTION_RE = new RegExp(`^(${SECTIONS.join("|")}):[ \\t]*(.*)$`);

/** 段名在行首才算：正文里提到段名不算 */
export function h3Form(prompt: string): H3Form | null {
  if (/(^|\n)subject_definitions:/.test(prompt)) return "reference";
  if (/(^|\n)integrated_multimodal_description:/.test(prompt)) return "text";
  return null;
}

/** 转写请求里带给后端的提示：这次用哪种写法、每个引用带不带图和声音 */
export type AdaptHints = {
  mode: H3Form;
  refs: { node_id: string; type?: NonNullable<RefView["type"]>; image: boolean; voice: boolean }[];
};

/**
 * 按此刻的提交计划（对原稿算的）给出转写提示：会走全能参考、并且这次实际带得上素材（参考图含故事板，或参考音频）
 * 就写全参考六段，否则写文生三字段——一个素材都没有时六段稿里的主体没有素材可指。
 * 引用的「有图」看这次是否带了参考图，「有声音」看是否带了参考音频（音频资产，或角色音色）。
 */
export function adaptHints(
  plan: Pick<SegmentPlan, "op" | "refs" | "imageCount" | "audioCount">,
): AdaptHints {
  const hasMaterial = plan.imageCount > 0 || plan.audioCount > 0;
  return {
    mode: plan.op === "omni" && hasMaterial ? "reference" : "text",
    refs: plan.refs.map((view) => ({
      node_id: view.id,
      ...(view.type ? { type: view.type } : {}),
      image: view.state === "image",
      voice: view.state === "audio" || view.voice === "used",
    })),
  };
}

type Section = { name: string; lines: string[] };

/** 按行首段名切段；第一个段名之前的文字（不该有）放进 name 为空的一段，原样保留 */
function splitSections(text: string): Section[] {
  const out: Section[] = [{ name: "", lines: [] }];
  for (const line of text.split("\n")) {
    const match = line.match(SECTION_RE);
    if (match) out.push({ name: match[1], lines: match[2] ? [match[2]] : [] });
    else out[out.length - 1].lines.push(line);
  }
  return out;
}

/** 去掉一段首尾的空行，段内的行原样保留 */
function trimLines(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && !lines[start].trim()) start++;
  while (end > start && !lines[end - 1].trim()) end--;
  return lines.slice(start, end);
}

const joinSections = (sections: Section[]): string =>
  sections
    .map(({ name, lines }) => {
      const body = lines.join("\n").trim();
      return name ? `${name}:\n${body}` : body;
    })
    .filter(Boolean)
    .join("\n\n");

/** 「<Picture 2>」「<Picture 2> and <Picture 3>」「<Picture 2>, <Picture 3> and <Picture 4>」 */
function joinAnd(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** 故事板覆盖的镜头：[Shot 1] / [Shot 1] to [Shot N]；镜头数不明或多于宫格时为 null */
function shotScope(shots: number): string | null {
  if (shots <= 0 || shots > 9) return null;
  return shots === 1 ? "[Shot 1]" : `[Shot 1] to [Shot ${shots}]`;
}

/**
 * 故事板的两行：subject_definitions 里的定义（官方「storyboard reference for [Shot …]」写法）和 retention_analysis 里的保留说明。
 * 与说明行（docs/design/故事板/故事板.md §18）同一套要求：宫格按从左到右、从上到下一格一镜，镜头比格子少时点明多出的格子不用；
 * 只借视角、站位、景别、镜头顺序和衔接，人物形象以主体定义为准；宫格固定横版，成片画幅不同时写明重新构图；
 * 画风按 detailed_description，宫格线、边框、编号、批注和宫格本身的笔触色调不进成片。
 * @param shots 出图时数出的镜头数；0 = 没识别到
 * @param ratio 成片画幅
 * @param picture 故事板在参考图里的编号（从 1 起）
 */
export function h3BoardLines(
  shots: number,
  ratio: string,
  picture: number,
): { definition: string; retention: string } {
  const label = `<Picture ${picture}>`;
  const scope = shotScope(shots);
  const { cols, rows } = boardLayout(shots);
  const cells = cols * rows;
  let definition: string;
  if (!scope) {
    definition = `${label} is a storyboard reference for the shots of this video, defining their viewpoint, subject placement, shot size, shot order and continuity between shots; its panels read left to right, top to bottom in shot order.`;
  } else {
    const spare =
      shots + 1 === cells
        ? `; panel ${cells} is unused`
        : shots < cells
          ? `; panels ${shots + 1}-${cells} are unused`
          : "";
    definition =
      shots === 1
        ? `${label} is a storyboard reference for [Shot 1], defining its viewpoint, subject placement and shot size; panel 1 maps to [Shot 1]${spare}.`
        : `${label} is a storyboard reference for ${scope}, defining their viewpoint, subject placement, shot size, shot order and continuity between shots; its panels read left to right, top to bottom, with panel N mapping to [Shot N]${spare}.`;
  }
  const reframe = ratio && ratio !== BOARD_RATIO ? `, reframed for ${ratio}` : "";
  const retention =
    `${label} (storyboard for ${scope ?? "all shots"}): partially_preserved - viewpoint, subject placement, shot size, shot order and continuity between shots follow the panels${reframe}; ` +
    "character appearance, costumes and set details follow the subject definitions, the video is rendered in the style described in detailed_description, " +
    "and the storyboard's grid lines, borders, panel numbers, annotation text, linework and colors do not appear in the video.";
  return { definition, retention };
}

/** subject_definitions 里的主体定义行：以 <Subject N> 开头 */
const SUBJECT_LINE = /^\s*<Subject \d+>/;

/** 一段文字里引用到的节点 id */
const refIdsOf = (text: string): string[] =>
  parsePrompt(text).flatMap((seg) => (seg.type === "ref" ? [seg.id] : []));

/** 把一行里的引用按 fn 换掉，预设 token 原样留给后面的通用展开 */
const replaceRefs = (line: string, fn: (id: string, label: string) => string): string =>
  parsePrompt(line)
    .map((seg) =>
      seg.type === "text"
        ? seg.text
        : seg.type === "ref"
          ? fn(seg.id, seg.label)
          : formatPromptPreset(seg.kind, seg.id, seg.label),
    )
    .join("");

/**
 * 转写稿里只当声音参考用的引用：在稿子里出现、却不在任何 <Subject N> 定义行里（转写时只有声音的旁白、音频）。
 * 提交时只带它的声音，角色后来补上的形象图转写稿没有用到，不带。
 */
export function h3VoiceOnlyRefs(prompt: string): Set<string> {
  const definitions = splitSections(prompt).find((item) => item.name === "subject_definitions");
  const looks = new Set(
    (definitions?.lines ?? []).filter((line) => SUBJECT_LINE.test(line)).flatMap(refIdsOf),
  );
  return new Set(refIdsOf(prompt).filter((id) => !looks.has(id)));
}

/** 转写稿第 N 号主体的说话人编号：正文里第一次写成「<Subject N> (Sx)」的那个 */
function speakerOf(prompt: string, subject: number): string | null {
  return prompt.match(new RegExp(`<Subject ${subject}>\\s*\\((S\\d+)\\)`))?.[1] ?? null;
}

/** subject_definitions 里含这个引用的 <Subject N> 定义行的 N */
function subjectOf(lines: string[], id: string): number | null {
  const line = lines.find((item) => SUBJECT_LINE.test(item) && refIdsOf(item).includes(id));
  const match = line?.match(/^\s*<Subject (\d+)>/);
  return match ? Number(match[1]) : null;
}

const numbers = (value: unknown): number[] =>
  Array.isArray(value) ? value.filter((item): item is number => typeof item === "number") : [];

/**
 * 把全参考六段转写稿组装成提交给 H3 的最终提示词：
 * - `@[名](节点id)` 按它在转写稿里的用途换成这次实际上传的素材编号：写在 subject_definitions 的 <Subject N> 定义行里
 *   是外观参考 → <Picture N>（角色主图 + 补充图写成 and 连起来）；其余位置（以引用开头的音色定义行、
 *   retention_analysis 的 reference 行）是声音参考 → <Audio N>（角色音色或音频资产）。用途需要的素材没带上时退回名字，
 *   不拿另一种素材顶替，由调用方阻止提交；
 * - 带故事板时在 subject_definitions、retention_analysis 最前面各加一行故事板说明；
 * - 定义成 <Subject N> 的角色同时带了形象和音色、转写稿又没写它的音色定义行时，在两段末尾补上 <Audio N> 的音色定义和保留说明
 *   （主体和说话人编号取自转写稿）；
 * - 不追加中文【人物参考】【人物音色对应】：对应关系已写在 subject_definitions 里。
 * @param prompt 转写稿
 * @param links 提示词里引用的资产连线（不含故事板）
 * @param input 已组装好的 input（取 images / audios 的顺序）
 * @param board 带入的故事板；没带为 null
 * @returns prompt 最终提示词；boardLine 故事板加进去的两行（定义 + 保留说明，空格连接，片场预览用），没带为空串；
 *   lookless 当外观参考、这次却一张形象图都没带上的角色名；voiceless 当声音参考、这次却没带上声音的引用名（调用方据此阻止提交）
 */
export function composeH3Reference(args: {
  prompt: string;
  links: readonly IncomingLink[];
  input: Record<string, unknown>;
  board: { assetId: string; shotCount: number; ratio: string } | null;
  tailFrame?: { assetId: string; fromNo: number } | null;
}): { prompt: string; boardLine: string; lookless: string[]; voiceless: string[] } {
  const images = numbers(args.input.images);
  const audios = numbers(args.input.audios);
  const labelOf = (list: number[], word: string, id: string | null | undefined) => {
    const n = toAssetNumber(id);
    const at = n === null ? -1 : list.indexOf(n);
    return at >= 0 ? `<${word} ${at + 1}>` : "";
  };
  const picture = (id: string | null | undefined) => labelOf(images, "Picture", id);
  const sound = (id: string | null | undefined) => labelOf(audios, "Audio", id);
  const byId = new Map(args.links.map((link) => [link.sourceId, link]));
  /** 角色这次带上的图：主图在前，补充图按保存顺序 */
  const rolePictures = (link: IncomingLink) => {
    const role = link.character;
    if (!role) return [];
    return [...new Set([role.avatarAssetId, ...role.extraAssetIds].map(picture).filter(Boolean))];
  };
  const sections = splitSections(args.prompt);
  const find = (name: string) => sections.find((item) => item.name === name);
  const definitions = find("subject_definitions");
  const retention = find("retention_analysis");
  const definitionLines = definitions?.lines ?? [];

  const lookless = new Map<string, string>();
  const voiceless = new Map<string, string>();
  /** 外观参考：角色换成它的图；一张都没带上时退回名字，不换成音色编号 */
  const asLook = (id: string, label: string) => {
    const link = byId.get(id);
    if (!link) return label;
    if (link.character) {
      const pictures = rolePictures(link);
      if (pictures.length > 0) return joinAnd(pictures);
      lookless.set(id, link.character.name || label);
      return label;
    }
    if (link.sourceKind === "audio") return sound(link.assetId) || label;
    return picture(link.assetId) || label;
  };
  /** 声音参考：角色换成它的音色、音频资产换成它自己；没带上时退回名字，不换成图片编号 */
  const asVoice = (id: string, label: string) => {
    const link = byId.get(id);
    const audio = sound(
      link?.sourceKind === "audio" ? link.assetId : link?.character?.voiceAssetId,
    );
    if (!audio) voiceless.set(id, link?.character?.name || label);
    return audio || label;
  };

  // 角色音色：定义成 <Subject N> 的角色形象和声音都带上了、转写稿只写了主体那一行时，这里补音色那一行；
  // 转写稿自己写了音色定义行的不再补
  const voiceLined = new Set(
    definitionLines.filter((line) => !SUBJECT_LINE.test(line)).flatMap(refIdsOf),
  );
  const voiceDefs: string[] = [];
  const voiceRets: string[] = [];
  for (const link of args.links) {
    const role = link.character;
    if (!role || voiceLined.has(link.sourceId) || rolePictures(link).length === 0) continue;
    const audio = sound(role.voiceAssetId);
    const subject = subjectOf(definitionLines, link.sourceId);
    if (!audio || !subject) continue;
    const speaker = speakerOf(args.prompt, subject);
    voiceDefs.push(
      `${audio} is the voice-timbre reference for <Subject ${subject}>${speaker ? ` (${speaker})` : ""}.`,
    );
    voiceRets.push(
      `${audio}: reference - <Subject ${subject}> speaks with the voice timbre of ${audio}; the words in the sample are not reused.`,
    );
  }

  const boardIndex = args.board ? images.indexOf(toAssetNumber(args.board.assetId) ?? -1) : -1;
  const boardLines =
    args.board && boardIndex >= 0
      ? h3BoardLines(args.board.shotCount, args.board.ratio, boardIndex + 1)
      : null;
  const tailIndex = args.tailFrame ? images.indexOf(toAssetNumber(args.tailFrame.assetId) ?? -1) : -1;
  const tailLines =
    args.tailFrame && tailIndex >= 0 ? h3TailFrameLines(tailIndex + 1, args.tailFrame.fromNo) : null;
  if (definitions) {
    // 定义段逐行按用途换：<Subject N> 行是外观，其余是声音
    const lines = trimLines(definitions.lines).map((line) =>
      replaceRefs(line, SUBJECT_LINE.test(line) ? asLook : asVoice),
    );
    definitions.lines = [
      ...(boardLines ? [boardLines.definition] : []),
      ...(tailLines ? [tailLines.definition] : []),
      ...lines,
      ...voiceDefs,
    ];
  }
  if (retention) {
    retention.lines = [
      ...(boardLines ? [boardLines.retention] : []),
      ...(tailLines ? [tailLines.retention] : []),
      // 保留段里的外观用 <Subject N>，原始引用对应音色样本，即使同一角色也有形象图。
      ...trimLines(retention.lines).map((line) => replaceRefs(line, asVoice)),
      ...voiceRets,
    ];
  }
  // 手改后写在其他段落的引用，按它在定义段里的用途换
  const voiceOnly = h3VoiceOnlyRefs(args.prompt);
  const joined = joinSections(sections);
  const prompt = expandPrompt(
    joined,
    (id, label) => (voiceOnly.has(id) ? asVoice : asLook)(id, label),
    (kind, id) => findPreset(kind, id)?.prompt,
  );
  return {
    prompt,
    boardLine: boardLines ? `${boardLines.definition} ${boardLines.retention}` : "",
    lookless: [...new Set(lookless.values())],
    voiceless: [...new Set(voiceless.values())],
  };
}
