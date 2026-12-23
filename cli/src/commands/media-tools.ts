import fs from "node:fs";
import path from "node:path";

/** 仅检查本机媒体工具所在路径，不执行外部程序。 */
export function findExecutable(
  name: "ffmpeg" | "ffprobe",
  env: NodeJS.ProcessEnv,
): string | undefined {
  const dirs = String(env.PATH || "")
    .split(path.delimiter)
    .filter(Boolean);
  const exts =
    process.platform === "win32"
      ? String(env.PATHEXT || ".EXE;.CMD;.BAT;.COM")
          .split(";")
          .filter(Boolean)
      : [""];
  for (const dir of dirs) {
    for (const ext of exts) {
      const full = path.join(dir, name + ext);
      try {
        if (!fs.statSync(full).isFile()) continue;
        fs.accessSync(full, fs.constants.X_OK);
        return full;
      } catch {
        // 继续找下一个候选路径
      }
    }
  }
  return undefined;
}
