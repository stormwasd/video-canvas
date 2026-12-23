/**
 * 景别下拉的选项，按从远到近排。中文是存档值（分镜表节点数据、拆分镜结果、视频提示词里都用它），
 * 界面显示时按 SHOT_SIZE_KEY 翻译成当前语言。
 */
// prettier-ignore
export const SHOT_SIZES = [
  // i18n-ignore: 存档值，显示走 storyboard:shotSize.*
  "大远景", "远景", "全景", "中景", "中近景", "近景", "特写", "大特写",
] as const;

/** 运镜下拉的选项；中文是存档值，界面显示时按 CAMERA_MOVE_KEY 翻译 */
// prettier-ignore
export const CAMERA_MOVES = [
  // i18n-ignore: 存档值，显示走 storyboard:cameraMove.*
  "固定", "推", "拉", "摇", "移", "跟", "升", "降",
  // i18n-ignore: 存档值，显示走 storyboard:cameraMove.*
  "环绕", "变焦", "甩镜", "手持", "航拍",
] as const;

/** 景别存档值 → 翻译 key（storyboard:shotSize.*） */
export const SHOT_SIZE_KEY = {
  大远景: "extremeLong",
  远景: "long",
  全景: "full",
  中景: "medium",
  中近景: "mediumCloseUp",
  近景: "closeUp",
  特写: "bigCloseUp",
  大特写: "extremeCloseUp",
} as const satisfies Record<(typeof SHOT_SIZES)[number], string>;

/** 运镜存档值 → 翻译 key（storyboard:cameraMove.*） */
export const CAMERA_MOVE_KEY = {
  固定: "static",
  推: "pushIn",
  拉: "pullOut",
  摇: "pan",
  移: "truck",
  跟: "follow",
  升: "craneUp",
  降: "craneDown",
  环绕: "orbit",
  变焦: "zoom",
  甩镜: "whipPan",
  手持: "handheld",
  航拍: "aerial",
} as const satisfies Record<(typeof CAMERA_MOVES)[number], string>;

/** 景别的英文缩写，下拉选项右侧小字；近景是 CU，特写用 BCU 区分开 */
export const SHOT_SIZE_ABBR: Record<(typeof SHOT_SIZES)[number], string> = {
  大远景: "ELS",
  远景: "LS",
  全景: "FS",
  中景: "MS",
  中近景: "MCU",
  近景: "CU",
  特写: "BCU",
  大特写: "ECU",
};

/** 新镜头的默认景别 */
export const DEFAULT_SHOT_SIZE = "中景"; // i18n-ignore: 存档值

/** 新镜头的默认运镜 */
export const DEFAULT_CAMERA_MOVE = "固定"; // i18n-ignore: 存档值

/** 新镜头的默认时长（秒） */
export const DEFAULT_SHOT_DURATION = 3;

/** 单个镜头时长的下限（秒） */
export const MIN_SHOT_DURATION = 1;

/** 单个镜头时长的上限（秒） */
export const MAX_SHOT_DURATION = 60;
