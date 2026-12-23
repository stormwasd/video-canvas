/**
 * 国际化检查（bun run i18n:check，CI 和 scripts/check.sh 都会跑；设计见 docs/design/国际化/国际化.md §6.8）：
 *   1. 每个命名空间 zh-CN 和 en-US 的 key 完全一致（数组长度也一致）；
 *   2. 同一个 key 两种语言里的 {{占位}}、$t(引用)、<标签> 一致，英文不能是空串；
 *   3. 每个翻译文件都登记在 src/i18n/index.ts 的 NAMESPACES 里；
 *   4. i18n-migrated.json 列出的文件里不能写死中文（注释、console.* 不算；确需保留的行加 // i18n-ignore: 原因）。
 *      加 --paths <路径...> 时改为检查这些路径（迁移过程中自查用）。
 * 有问题时逐条打印并以退出码 1 结束。
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const ROOT = join(import.meta.dir, "..");
const LOCALES_DIR = join(ROOT, "src/locales");
const SOURCE = "zh-CN";
const TARGETS = ["en-US"];

const problems: string[] = [];

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/** 把嵌套 JSON 摊平成「点号路径 → 叶子」；数组整体算一个叶子，另外比较长度 */
function flatten(value: Json, prefix = "", out = new Map<string, Json>()) {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  } else {
    out.set(prefix, value);
  }
  return out;
}

/** 文案里需要两种语言一致的记号：{{占位}}、$t(引用)、<标签> */
function tokens(value: Json): string[] {
  const text = Array.isArray(value) ? value.join("\u0000") : String(value);
  const found = [
    ...[...text.matchAll(/\{\{\s*([\w.]+)\s*(?:,[^}]*)?\}\}/g)].map((m) => `{{${m[1]}}}`),
    ...[...text.matchAll(/\$t\(([^)]+)\)/g)].map((m) => `$t(${m[1]})`),
    ...[...text.matchAll(/<\/?(\w+)\s*\/?>/g)].map((m) => `<${m[1]}>`),
  ];
  return [...new Set(found)].sort();
}

function readJson(path: string): Json {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Json;
  } catch (error) {
    problems.push(`${relative(ROOT, path)}：不是合法的 JSON（${(error as Error).message}）`);
    return {};
  }
}

// ---------- 1–3：翻译文件 ----------
const namespaces = readdirSync(join(LOCALES_DIR, SOURCE))
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.replace(/\.json$/, ""));
const registry = readFileSync(join(ROOT, "src/i18n/index.ts"), "utf8");

for (const ns of namespaces) {
  if (!new RegExp(`NAMESPACES\\s*=\\s*\\[[^\\]]*"${ns}"`).test(registry)) {
    problems.push(`命名空间 ${ns} 没有登记在 src/i18n/index.ts 的 NAMESPACES 里`);
  }
  const source = flatten(readJson(join(LOCALES_DIR, SOURCE, `${ns}.json`)));
  for (const lng of TARGETS) {
    const path = join(LOCALES_DIR, lng, `${ns}.json`);
    if (!existsSync(path)) {
      problems.push(`缺少翻译文件 src/locales/${lng}/${ns}.json`);
      continue;
    }
    const target = flatten(readJson(path));
    for (const key of source.keys()) {
      if (!target.has(key)) problems.push(`${lng}/${ns}.json 缺少 key：${key}`);
    }
    for (const [key, value] of target) {
      if (!source.has(key)) {
        problems.push(`${lng}/${ns}.json 多出 key（中文里没有）：${key}`);
        continue;
      }
      const zh = source.get(key)!;
      if (value === "" || (Array.isArray(value) && value.some((v) => v === ""))) {
        problems.push(`${lng}/${ns}.json 的 ${key} 是空串`);
      }
      if (
        Array.isArray(zh) !== Array.isArray(value) ||
        (Array.isArray(zh) && zh.length !== (value as Json[]).length)
      ) {
        problems.push(`${lng}/${ns}.json 的 ${key} 数组长度与中文不一致`);
      }
      const a = tokens(zh).join(" ");
      const b = tokens(value).join(" ");
      if (a !== b) problems.push(`${ns}:${key} 的占位/引用/标签不一致：中文 [${a}]，${lng} [${b}]`);
    }
  }
}
for (const lng of TARGETS) {
  for (const f of readdirSync(join(LOCALES_DIR, lng))) {
    if (f.endsWith(".json") && !namespaces.includes(f.replace(/\.json$/, ""))) {
      problems.push(`src/locales/${lng}/${f} 在中文里没有对应文件`);
    }
  }
}

// ---------- 4：已迁移文件里的硬编码中文 ----------
const HAN = /\p{Script=Han}/u;
// 迁移中想检查某些目录时：bun scripts/i18n-check.ts --paths src/components/canvas src/utils/canvas
const pathsFlag = process.argv.indexOf("--paths");
const migrated =
  pathsFlag >= 0
    ? process.argv.slice(pathsFlag + 1)
    : ((readJson(join(ROOT, "i18n-migrated.json")) as { paths?: string[] }).paths ?? []);

function listFiles(path: string): string[] {
  const abs = join(ROOT, path);
  if (!existsSync(abs)) {
    problems.push(`i18n-migrated.json 里的 ${path} 不存在，请更新清单`);
    return [];
  }
  if (statSync(abs).isFile()) return [abs];
  return readdirSync(abs, { recursive: true, encoding: "utf8" })
    .map((f) => join(abs, f))
    .filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith(".d.ts"));
}

/** 节点是否在 console.xxx(...) 的参数里 */
function insideConsole(node: ts.Node): boolean {
  for (let p = node.parent; p; p = p.parent) {
    if (
      ts.isCallExpression(p) &&
      ts.isPropertyAccessExpression(p.expression) &&
      ts.isIdentifier(p.expression.expression) &&
      p.expression.expression.text === "console"
    ) {
      return true;
    }
  }
  return false;
}

for (const file of [...new Set(migrated.flatMap(listFiles))]) {
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  const sf = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const visit = (node: ts.Node) => {
    let literal: string | null = null;
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      literal = node.text;
    } else if (ts.isJsxText(node)) {
      literal = node.text;
    }
    if (literal && HAN.test(literal) && !insideConsole(node)) {
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
      const ignored =
        /i18n-ignore/.test(lines[line] ?? "") || /i18n-ignore/.test(lines[line - 1] ?? "");
      if (!ignored) {
        problems.push(
          `${relative(ROOT, file)}:${line + 1} 写死了中文：${JSON.stringify(literal.trim().slice(0, 40))}，请改用 t()`,
        );
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

if (problems.length > 0) {
  console.error(`国际化检查发现 ${problems.length} 个问题：\n`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`国际化检查通过：${namespaces.length} 个命名空间，${migrated.length} 个已迁移路径。`);
