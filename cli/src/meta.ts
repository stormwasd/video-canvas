// CLI 自身信息：名称、渠道与版本号，version / status / doctor 共用。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const CLI_NAME = "video-canvas-cli";

/**
 * CLI 目前是 beta：命令名与参数会尽量稳定，但输出格式、提示语、子命令仍可能调整。
 * 这个标记同时出现在 --help、--version 与站点文档里，不要只在其中一处改。
 */
export const CLI_CHANNEL = "beta";

/**
 * CLI 自己的版本号，与站点版本无关：命令行可以单独发版、单独修 bug。
 * 安装包会把 package.json 一起带上，所以装完之后读到的就是安装时的那个版本。
 *
 * 源码在 src/、产物在 dist/，两种位置的上一级都是 cli/（package.json 所在）。
 */
export function cliVersion(): string {
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const raw = fs.readFileSync(path.join(here, "..", "package.json"), "utf8");
    const parsed = JSON.parse(raw) as { version?: string };
    return typeof parsed.version === "string" && parsed.version ? parsed.version : "0.0.0";
  } catch {
    // 源码被单独拷走、package.json 不在旁边：不报错，给一个显然不是正式版的值
    return "0.0.0";
  }
}

/** version / status / doctor 里共用的 CLI 信息。 */
export function cliInfo(): {
  name: string;
  version: string;
  channel: string;
  node: string;
  os: string;
  arch: string;
} {
  return {
    name: CLI_NAME,
    version: cliVersion(),
    channel: CLI_CHANNEL,
    node: process.version,
    os: process.platform,
    arch: process.arch,
  };
}
