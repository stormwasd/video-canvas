/** CLI 默认沿用原有中文输出，显式设置 VC_LOCALE=en-US 时使用英语。 */
export function cliLocale(): "zh-CN" | "en-US" {
  return process.env.VC_LOCALE?.toLowerCase() === "en-us" ? "en-US" : "zh-CN";
}

/** 用户界面的固定文案，按当前进程选择语言。 */
export function cliText(zh: string, en: string): string {
  return cliLocale() === "en-US" ? en : zh;
}
