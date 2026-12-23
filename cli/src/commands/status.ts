import fs from "node:fs";
import { findExecutable } from "./media-tools.ts";
import { APIError, normalizeBase, request, siteRootOf } from "../client.ts";
import { cliText as t } from "../locale.ts";
import { CLI_NAME, cliInfo } from "../meta.ts";
import type { Credits, Ctx, Me } from "../types.ts";
import { baseOf, emit } from "./shared.ts";

const timeoutMs = 5000;

// 诊断会展示当前接口地址。拒绝包含凭据的 URL，错误消息也不能回显原值。
export function diagnosticBase(raw: unknown): string {
  const value = String(raw).trim();
  const url = URL.parse(value);
  if (!url || !/^https?:\/\//i.test(value))
    throw new APIError(
      -1,
      t("API 地址必须是有效的 HTTP 或 HTTPS 地址", "Expected an HTTP or HTTPS API URL"),
      2,
    );
  if (url.username || url.password || /^https?:\/\/[^/?#]*@/i.test(value))
    throw new APIError(
      -1,
      t("API 地址不能包含用户名或口令", "Remove credentials from the API URL"),
      2,
    );
  if (/[?#]/.test(value))
    throw new APIError(
      -1,
      t("API 地址不能包含查询串或片段", "Remove the query string and fragment from the API URL"),
      2,
    );
  return normalizeBase(value);
}

function get<T>(ctx: Ctx, route: string): Promise<T> {
  return request<T>({
    base: baseOf(ctx),
    token: ctx.token,
    path: route,
    fetchImpl: ctx.fetchImpl,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

// HTTP 成功不代表响应符合账号契约。只保留校验过的字段，避免透传嵌套数据。
class InvalidResponse extends Error {}

async function readAccount(ctx: Ctx): Promise<Me> {
  const account = await get<Me>(ctx, "/me");
  if (
    typeof account?.username !== "string" ||
    !account.username.trim() ||
    (account.nickname !== undefined && typeof account.nickname !== "string") ||
    (account.role !== undefined && typeof account.role !== "string")
  ) {
    throw new InvalidResponse(
      t("账号响应格式异常，请检查站点接口", "Invalid account response. Check the site API."),
    );
  }
  const { username, nickname, role } = account;
  return { username, nickname, role };
}

async function readCredits(ctx: Ctx): Promise<Credits> {
  const data = await get<Credits>(ctx, "/credits");
  if (!data || ![data.balance, data.frozen, data.available].every(Number.isSafeInteger)) {
    throw new InvalidResponse(
      t("积分响应格式异常，请检查站点接口", "Invalid credits response. Check the site API."),
    );
  }
  const { balance, frozen, available } = data;
  return { balance, frozen, available };
}

const expired = t("登录态已过期，请重新执行 vc login", "Session expired. Run vc login again.");
function signIn(ctx: Ctx): string {
  return ctx.baseMismatch
    ? t(
        "当前站点与登录站点不同，请执行 vc login --base 指定站点",
        "Different site. Sign in using vc login --base.",
      )
    : t("未登录，请执行 vc login", "Signed out. Run vc login.");
}

// 不转发服务端的原始正文、请求地址或错误附加数据。
function failure(err: unknown): string {
  if (err instanceof InvalidResponse) return err.message;
  if (err instanceof APIError && err.status === 401) return expired;
  if (err instanceof APIError && err.status >= 400)
    return t(`请求失败（HTTP ${err.status}）`, `Request failed (HTTP ${err.status})`);
  return t(
    "请求超时或站点不可用，请检查网络和接口地址",
    "Request timed out or site unavailable. Check your network and API URL.",
  );
}

async function status(ctx: Ctx) {
  const base = baseOf(ctx);
  const cli = cliInfo();
  let user: Me | undefined;
  let credits: Credits | undefined;
  let sessionExpired = false;
  if (ctx.token) {
    try {
      const account = await readAccount(ctx);
      credits = await readCredits(ctx);
      user = account;
    } catch (err) {
      if (!(err instanceof APIError && err.status === 401))
        throw new APIError(
          err instanceof APIError ? err.code : -1,
          failure(err),
          err instanceof APIError ? err.status : 0,
        );
      sessionExpired = true;
    }
  }
  const data = {
    cli,
    base,
    logged_in: Boolean(user),
    user,
    credits,
    ...(sessionExpired && { session_expired: true }),
    ...(ctx.baseMismatch && { base_mismatch: ctx.baseMismatch }),
  };
  const name = user?.nickname || user?.username;
  const account = user
    ? t(`${name}（${user.role ?? "-"}）`, `${name} (${user.role ?? "-"})`)
    : sessionExpired
      ? expired
      : signIn(ctx);
  const lines = [
    `${CLI_NAME} ${cli.version} (${cli.channel})`,
    t(`接口：${base}`, `API: ${base}`),
    t(`登录：${account}`, `Account: ${account}`),
  ];
  if (credits)
    lines.push(
      t(
        `积分：余额 ${credits.balance}  冻结 ${credits.frozen}  可用 ${credits.available}`,
        `Credits: ${credits.available} available, ${credits.frozen} frozen, balance ${credits.balance}`,
      ),
    );
  emit(ctx, data, lines.join("\n"));
}

interface Item {
  name: string;
  status: "ok" | "warn" | "fail";
  detail: string;
}

/** 健康接口兼容早期字符串版本和当前版本对象，只展示已知的依赖状态。 */
async function checkServer(ctx: Ctx, base: string): Promise<Item> {
  const name = "server";
  try {
    const res = await ctx.fetchImpl(siteRootOf(base) + "/health", {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = (await res.json().catch(() => null)) as {
      code?: number;
      data?: {
        status?: string;
        version?: string | { version?: string };
        deps?: Record<string, unknown>;
      };
    } | null;
    const data = body?.data;
    const healthy = res.ok && body?.code === 0 && data?.status === "ok";
    const version = typeof data?.version === "string" ? data.version : data?.version?.version;
    const info = [
      healthy
        ? t("可达", "Reachable")
        : t(`服务不可用（HTTP ${res.status}）`, `Unavailable (HTTP ${res.status})`),
    ];
    if (
      typeof version === "string" &&
      (version === "dev" || /^v?\d+\.\d+\.\d+[\w.+-]*$/.test(version))
    )
      info.push(t(`站点版本 ${version}`, `Version ${version}`));
    for (const key of ["database", "redis"]) {
      const value = data?.deps?.[key];
      if (typeof value === "string" && ["ok", "down", "disabled", "degraded"].includes(value))
        info.push(`${key}=${value}`);
    }
    return { name, status: healthy ? "ok" : "fail", detail: info.join(", ") };
  } catch (err) {
    return { name, status: "fail", detail: failure(err) };
  }
}

async function checkAccount(ctx: Ctx): Promise<Item> {
  const name = "account";
  if (!ctx.token) return { name, status: "warn", detail: signIn(ctx) };
  try {
    const me = await readAccount(ctx);
    return { name, status: "ok", detail: me.nickname || me.username };
  } catch (err) {
    return { name, status: "fail", detail: failure(err) };
  }
}

export async function diagnostics(ctx: Ctx, command: "doctor" | "status"): Promise<void> {
  if (command === "status") return status(ctx);
  const cli = cliInfo();
  const items: Item[] = [
    {
      name: "cli",
      status: "ok",
      detail: `${cli.name} ${cli.version} (${cli.channel}), Node ${cli.node}, ${cli.os}/${cli.arch}`,
    },
  ];
  const exists = fs.existsSync(ctx.credsPath);
  const found = exists && Boolean(ctx.creds?.token);
  items.push({
    name: "credentials",
    status: found ? "ok" : "warn",
    detail: found
      ? t("已找到凭据文件", "Credentials found")
      : exists
        ? t("凭据文件损坏或不可读", "Invalid or unreadable credentials")
        : t("没有凭据文件", "No credentials file"),
  });
  if (ctx.base) {
    items.push({ name: "base", status: "ok", detail: ctx.base });
    items.push(...(await Promise.all([checkAccount(ctx), checkServer(ctx, ctx.base)])));
  } else {
    items.push({
      name: "base",
      status: "fail",
      detail:
        ctx.baseError instanceof APIError
          ? ctx.baseError.message
          : t("未配置 API 地址，请用 --base 指定", "No API URL configured. Use --base."),
    });
  }
  for (const name of ["ffmpeg", "ffprobe"] as const) {
    const file = findExecutable(name, ctx.env);
    items.push({
      name,
      status: file ? "ok" : "warn",
      detail:
        file ??
        t(
          `未找到 ${name}，需要媒体处理时请安装并加入 PATH`,
          `Install ${name} on PATH for media operations.`,
        ),
    });
  }
  const lines = items.map((i) => `[${i.status}] ${i.name}${t("：", ": ")}${i.detail}`);
  const count = (state: Item["status"]) => items.filter((i) => i.status === state).length;
  lines.push(
    t(
      `自检结果：${count("fail")} 项失败，${count("warn")} 项提醒，${count("ok")} 项正常`,
      `Checks: ${count("fail")} failed, ${count("warn")} warnings, ${count("ok")} passed`,
    ),
  );
  emit(ctx, { ok: count("fail") === 0, items }, lines.join("\n"));
}
