import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { ok, runCli, startSite, tempConfig } from "./helpers/site.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(here, "..", "package.json"), "utf8")) as {
  version: string;
};

const me = ok({ id: 1, username: "alice", nickname: "Alice", role: "user" });
const credits = ok({ balance: 100, frozen: 10, available: 90 });
const healthOk = ok({
  status: "ok",
  deps: { database: "ok", redis: "disabled" },
  version: "0.8.5",
});

/** 造一个只含指定可执行文件（空内容）的临时 bin 目录。 */
function tempBin(names: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vc-bin-"));
  for (const name of names) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, "#!/bin/sh\nexit 0\n");
    fs.chmodSync(file, 0o755);
  }
  return dir;
}

function parseJson(res: { stdout: string }): {
  ok: boolean;
  data: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
} {
  const line = res.stdout.trim().split("\n").at(-1) ?? "";
  return JSON.parse(line);
}

test("status：已登录时一次返回 CLI 版本、接口、账号与积分", async () => {
  const site = await startSite((req) => {
    if (req.method === "GET" && req.path === "/api/v1/me") return me;
    if (req.method === "GET" && req.path === "/api/v1/credits") return credits;
    return undefined;
  });
  try {
    const env = { XDG_CONFIG_HOME: tempConfig({ base: site.base, token: "SECRET" }) };
    const json = await runCli(["status", "--json"], env);
    assert.equal(json.code, 0, json.stderr);
    const body = parseJson(json);
    assert.equal(body.ok, true);
    assert.equal(body.data.cli.name, "video-canvas-cli");
    assert.equal(body.data.cli.version, pkg.version);
    assert.equal(body.data.cli.channel, "beta");
    assert.equal(body.data.base, `${site.base}/api/v1`);
    assert.equal(body.data.logged_in, true);
    assert.equal(body.data.user.username, "alice");
    assert.equal(body.data.credits.available, 90);
    assert.equal(site.requests[0]?.headers.authorization, "Bearer SECRET");
    assert.doesNotMatch(json.stdout, /SECRET/);

    const human = await runCli(["status"], env);
    assert.equal(human.code, 0, human.stderr);
    assert.match(
      human.stdout,
      new RegExp(`video-canvas-cli ${pkg.version.replace(/\./g, "\\.")} \\(beta\\)`),
    );
    assert.match(human.stdout, /接口：http:\/\/127\.0\.0\.1:\d+\/api\/v1/);
    assert.match(human.stdout, /登录：Alice（user）/);
    assert.match(human.stdout, /可用 90/);
  } finally {
    await site.close();
  }
});

test("status：未登录也正常返回，只报告 state 不发鉴权请求", async () => {
  const site = await startSite(() => undefined);
  try {
    const env = { XDG_CONFIG_HOME: tempConfig() };
    const res = await runCli(["status", "--base", site.base, "--json"], env);
    assert.equal(res.code, 0, res.stderr);
    const body = parseJson(res);
    assert.equal(body.data.logged_in, false);
    assert.equal(body.data.user, undefined);
    assert.equal(body.data.credits, undefined);
    assert.equal(site.requests.length, 0);

    const human = await runCli(["status", "--base", site.base], env);
    assert.match(human.stdout, /未登录/);
  } finally {
    await site.close();
  }
});

test("status：令牌过期时报告 session_expired 且不继续查积分", async () => {
  const site = await startSite((req) => {
    if (req.path === "/api/v1/me") {
      return { status: 401, body: { code: 20003, msg: "登录已过期" } };
    }
    if (req.path === "/api/v1/credits") return credits;
    return undefined;
  });
  try {
    const env = { XDG_CONFIG_HOME: tempConfig({ base: site.base, token: "OLD" }) };
    const res = await runCli(["status", "--json"], env);
    assert.equal(res.code, 0, res.stderr);
    const body = parseJson(res);
    assert.equal(body.data.logged_in, false);
    assert.equal(body.data.session_expired, true);
    assert.equal(body.data.credits, undefined);
    assert.equal(
      site.requests.some((r) => r.path === "/api/v1/credits"),
      false,
    );
    const human = await runCli(["status"], env);
    assert.match(human.stdout, /过期/);
  } finally {
    await site.close();
  }
});

test("doctor：全部就绪时逐项 ok，健康检查走站点根 /health", async () => {
  const site = await startSite((req) => {
    if (req.path === "/health") return healthOk;
    if (req.path === "/api/v1/me") return me;
    return undefined;
  });
  try {
    const env = {
      XDG_CONFIG_HOME: tempConfig({ base: site.base, token: "SECRET" }),
      PATH: tempBin(["ffmpeg", "ffprobe"]),
    };
    const res = await runCli(["doctor", "--json"], env);
    assert.equal(res.code, 0, res.stderr);
    const body = parseJson(res);
    assert.equal(body.data.ok, true);
    const byName = Object.fromEntries(
      (body.data.items as Array<{ name: string; status: string; detail: string }>).map((it) => [
        it.name,
        it,
      ]),
    );
    for (const name of ["cli", "credentials", "base", "account", "server", "ffmpeg", "ffprobe"]) {
      assert.equal(byName[name]?.status, "ok", `${name}: ${byName[name]?.detail}`);
    }
    assert.match(byName.server.detail, /0\.8\.5/);
    assert.equal(
      site.requests.some((r) => r.path === "/health"),
      true,
    );
    assert.doesNotMatch(res.stdout, /SECRET/);

    const human = await runCli(["doctor"], env);
    assert.equal(human.code, 0, human.stderr);
    assert.match(human.stdout, /\[ok\] server：/);
    assert.match(human.stdout, /0 项失败/);
  } finally {
    await site.close();
  }
});

test("doctor：站点降级、登录过期与缺少 ffmpeg 时标记 fail/warn 且 ok=false", async () => {
  const site = await startSite((req) => {
    if (req.path === "/health") {
      return {
        status: 503,
        body: {
          code: 0,
          msg: "degraded",
          data: { status: "degraded", deps: { database: "down", redis: "ok" }, version: "0.8.5" },
        },
      };
    }
    if (req.path === "/api/v1/me") {
      return { status: 401, body: { code: 20003, msg: "登录已过期" } };
    }
    return undefined;
  });
  try {
    const env = {
      XDG_CONFIG_HOME: tempConfig({ base: site.base, token: "SECRET" }),
      PATH: fs.mkdtempSync(path.join(os.tmpdir(), "vc-bin-empty-")),
    };
    const res = await runCli(["doctor", "--json"], env);
    assert.equal(res.code, 0, res.stderr);
    const body = parseJson(res);
    assert.equal(body.data.ok, false);
    const items = body.data.items as Array<{ name: string; status: string; detail: string }>;
    const byName = Object.fromEntries(items.map((it) => [it.name, it]));
    assert.equal(byName.server.status, "fail");
    assert.match(byName.server.detail, /database=down/);
    assert.equal(byName.account.status, "fail");
    assert.match(byName.account.detail, /vc login/);
    assert.equal(byName.ffmpeg.status, "warn");
    assert.equal(byName.ffprobe.status, "warn");
    assert.equal(byName.credentials.status, "ok");
    const human = await runCli(["doctor"], env);
    assert.match(human.stdout, /\[fail\] server/);
    assert.match(human.stdout, /\[warn\] ffmpeg/);
  } finally {
    await site.close();
  }
});

test("doctor：未配置接口地址与凭据时 base fail、credentials warn", async () => {
  const env = {
    XDG_CONFIG_HOME: tempConfig(),
    PATH: tempBin(["ffmpeg", "ffprobe"]),
  };
  const res = await runCli(["doctor", "--json"], env);
  assert.equal(res.code, 0, res.stderr);
  const body = parseJson(res);
  assert.equal(body.data.ok, false);
  const items = body.data.items as Array<{ name: string; status: string }>;
  const byName = Object.fromEntries(items.map((it) => [it.name, it]));
  assert.equal(byName.base.status, "fail");
  assert.equal(byName.credentials.status, "warn");
  assert.equal(byName.server, undefined);
  assert.equal(byName.account, undefined);
});

test("doctor 的 --help 输出包含新命令说明", () => {
  const help = execFileSync(process.execPath, [path.join(here, "..", "dist", "cli.js"), "--help"], {
    encoding: "utf8",
    env: { ...process.env, VC_NO_UPDATE_CHECK: "1" },
  });
  assert.match(help, /vc status|status\s+查看 CLI 版本/);
  assert.match(help, /doctor\s+逐项自检/);
});

test("doctor：/health 的 version 为对象时展示版本号而不是 [object Object]", async () => {
  const site = await startSite((req) => {
    if (req.path === "/health")
      return ok({
        status: "ok",
        deps: { database: "ok", redis: "disabled" },
        version: {
          version: "dev",
          git_commit: "none",
          build_time: "unknown",
          go_version: "go1.27.3",
        },
      });
    if (req.path === "/api/v1/me") return me;
    return undefined;
  });
  try {
    const env = {
      XDG_CONFIG_HOME: tempConfig({ base: site.base, token: "SECRET" }),
      PATH: tempBin(["ffmpeg", "ffprobe"]),
    };
    const res = await runCli(["doctor", "--json"], env);
    assert.equal(res.code, 0, res.stderr);
    const body = parseJson(res);
    const byName = Object.fromEntries(
      (body.data.items as Array<{ name: string; detail: string }>).map((it) => [it.name, it]),
    );
    assert.match(byName.server.detail, /站点版本 dev/);
    assert.doesNotMatch(res.stdout, /\[object Object\]/);
  } finally {
    await site.close();
  }
});

test("status/doctor：拒绝带凭据、查询串或片段的 base，输出不回显口令且 doctor 仍按自检契约退出 0", async () => {
  const site = await startSite(() => undefined);
  const badBases = [
    ["http://alice:TOPSECRET@127.0.0.1:1", /不能包含用户名或口令/],
    [`${site.base}?token=TOPSECRET`, /不能包含查询串或片段/],
    [`${site.base}#TOPSECRET`, /不能包含查询串或片段/],
  ] as const;
  try {
    for (const [bad, pattern] of badBases) {
      const env = { XDG_CONFIG_HOME: tempConfig() };
      const status = await runCli(["status", "--base", bad, "--json"], env);
      assert.equal(status.code, 2, status.stdout + status.stderr);
      assert.match(status.stdout, pattern);
      assert.doesNotMatch(status.stdout + status.stderr, /TOPSECRET|alice/);

      const doctor = await runCli(["doctor", "--base", bad, "--json"], env);
      assert.equal(doctor.code, 0, doctor.stderr);
      const body = parseJson(doctor);
      assert.equal(body.data.ok, false);
      const base = (
        body.data.items as Array<{ name: string; status: string; detail: string }>
      ).find((item) => item.name === "base");
      assert.equal(base?.status, "fail");
      assert.match(base?.detail ?? "", pattern);
      assert.doesNotMatch(doctor.stdout + doctor.stderr, /TOPSECRET|alice/);
    }
    const stored = await runCli(["doctor", "--json"], {
      XDG_CONFIG_HOME: tempConfig({ base: "http://alice:TOPSECRET@127.0.0.1:1", token: "SECRET" }),
    });
    assert.equal(stored.code, 0, stored.stderr);
    const storedBody = parseJson(stored);
    assert.equal(storedBody.data.ok, false);
    assert.doesNotMatch(stored.stdout + stored.stderr, /TOPSECRET|alice|SECRET/);
    assert.equal(site.requests.length, 0);
  } finally {
    await site.close();
  }
});

test("doctor：HTTP 200 的空响应不算健康，data.ok=false 但退出码仍为 0", async (context) => {
  const site = await startSite((req) => {
    if (req.path === "/health") return { status: 200, body: {} };
    if (req.path === "/api/v1/me") return me;
    return undefined;
  });
  context.after(() => site.close());
  const env = {
    XDG_CONFIG_HOME: tempConfig({ base: site.base, token: "SECRET" }),
    PATH: tempBin(["ffmpeg", "ffprobe"]),
  };
  const res = await runCli(["doctor", "--json"], env);
  assert.equal(res.code, 0, res.stderr);
  const body = parseJson(res);
  assert.equal(body.data.ok, false);
  const server = (body.data.items as Array<{ name: string; status: string; detail: string }>).find(
    (item) => item.name === "server",
  );
  assert.equal(server?.status, "fail");
  assert.match(server?.detail ?? "", /HTTP 200/);
  assert.doesNotMatch(res.stdout, /可达/);
  const human = await runCli(["doctor"], env);
  assert.equal(human.code, 0, human.stderr);
  assert.match(human.stdout, /\[fail\] server/);
});

test("诊断结果不回显服务端错误正文、令牌和签名地址", async (context) => {
  const site = await startSite(({ path }) => {
    if (path === "/health")
      return ok({
        status: "ok",
        deps: { database: "ok", token: "PRIVATEVALUE" },
        version: "https://example.org/?signature=PRIVATEVALUE",
      });
    return {
      status: 400,
      body: { code: 400, msg: "请求失败 Bearer PRIVATEVALUE", data: { token: "PRIVATEVALUE" } },
    };
  });
  context.after(() => site.close());
  const env = { XDG_CONFIG_HOME: tempConfig({ base: site.base, token: "PRIVATEVALUE" }) };
  for (const args of [["status", "--json"], ["doctor", "--json"], ["doctor"]]) {
    const res = await runCli(args, env);
    assert.equal(res.code, args[0] === "status" ? 1 : 0);
    assert.doesNotMatch(res.stdout + res.stderr, /PRIVATEVALUE/);
  }
});

test("英文帮助和诊断区分未登录与跨站点，旧令牌不会被带到新地址", async (context) => {
  const site = await startSite(({ path }) => (path === "/health" ? healthOk : undefined));
  context.after(() => site.close());
  const env = {
    VC_LOCALE: "en-US",
    XDG_CONFIG_HOME: tempConfig({ base: "https://example.org", token: "secret" }),
  };
  const help = await runCli(["--help"], env);
  assert.match(help.stdout, /doctor.*ffprobe/);
  for (const command of ["status", "doctor"]) {
    const r = await runCli([command, "--base", site.base], env);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /vc login/);
    assert.doesNotMatch(r.stdout, /[一-龥]/);
  }
  assert.deepEqual(
    site.requests.map((r) => [r.method, r.path, r.headers.authorization]),
    [["GET", "/health", undefined]],
  );
});

test("账号响应缺失或字段异常时不判定为已登录，不请求积分或回显嵌套对象", async (context) => {
  const site = await startSite((req) =>
    req.path === "/health"
      ? healthOk
      : req.path === "/api/v1/me"
        ? ok({ nickname: { token: "nested-private-value" } })
        : credits,
  );
  context.after(() => site.close());
  const config = tempConfig({ base: site.base, token: "test-token" });
  context.after(() => fs.rmSync(config, { recursive: true, force: true }));
  const env = { XDG_CONFIG_HOME: config };
  const status = await runCli(["status", "--json"], env);
  const doctor = await runCli(["doctor", "--json"], env);
  assert.equal(status.code, 1);
  assert.equal(
    parseJson(doctor).data.items.find((item: { name: string }) => item.name === "account").status,
    "fail",
  );
  assert.doesNotMatch(status.stdout + doctor.stdout, /nested-private-value/);
  assert.ok(!site.requests.some((req) => req.path === "/api/v1/credits"));
});
test("积分响应字段异常时拒绝展示无效余额", async (context) => {
  const site = await startSite((req) =>
    req.path === "/api/v1/me"
      ? me
      : ok({ balance: { detail: "nested-private-value" }, frozen: 0, available: 0 }),
  );
  context.after(() => site.close());
  const config = tempConfig({ base: site.base, token: "test-token" });
  context.after(() => fs.rmSync(config, { recursive: true, force: true }));
  const status = await runCli(["status", "--json"], {
    XDG_CONFIG_HOME: config,
    VC_LOCALE: "en-US",
  });
  assert.equal(status.code, 1);
  assert.match(status.stdout, /Invalid credits response/);
  assert.doesNotMatch(status.stdout, /nested-private-value/);
});

test("status：允许省略昵称和角色，但拒绝契约外的空值", async (context) => {
  let profile: Record<string, unknown> = { username: "alice" };
  const site = await startSite((req) => (req.path === "/api/v1/me" ? ok(profile) : credits));
  context.after(() => site.close());
  const config = tempConfig({ base: site.base, token: "test-token" });
  context.after(() => fs.rmSync(config, { recursive: true, force: true }));
  const status = () => runCli(["status", "--json"], { XDG_CONFIG_HOME: config });
  assert.equal((await status()).code, 0);
  for (const field of ["nickname", "role"]) {
    profile = { username: "alice", [field]: null };
    const result = await status();
    assert.equal(result.code, 1);
    assert.match(result.stdout, /账号响应格式异常/);
  }
  assert.equal(site.requests.filter((req) => req.path === "/api/v1/credits").length, 1);
});
