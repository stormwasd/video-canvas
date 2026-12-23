import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import { ok, runCli, startSite, tempConfig } from "./helpers/site.ts";

const PROBE_VIDEO = JSON.stringify({
  streams: [
    {
      codec_type: "video",
      codec_name: "h264",
      width: 1280,
      height: 720,
      avg_frame_rate: "30000/1001",
    },
    { codec_type: "audio", codec_name: "aac" },
  ],
  format: { duration: "2.5", format_name: "mov,mp4,m4a,3gp,3g2,mj2" },
});

const PROBE_IMAGE = JSON.stringify({
  streams: [{ codec_type: "video", codec_name: "png", width: 64, height: 32 }],
  format: { format_name: "png_pipe" },
});

const PROBE_AUDIO_COVER = JSON.stringify({
  streams: [
    { codec_type: "audio", codec_name: "mp3", disposition: { default: 1 } },
    {
      codec_type: "video",
      codec_name: "mjpeg",
      width: 64,
      height: 64,
      avg_frame_rate: "90000/1",
      disposition: { attached_pic: 1 },
    },
  ],
  format: { duration: "2.0", format_name: "mp3" },
});

const PROBE_AUDIO_ONLY_VIDEO = JSON.stringify({
  streams: [{ codec_type: "audio", codec_name: "aac" }],
  format: { duration: "2.0", format_name: "mov,mp4,m4a,3gp,3g2,mj2" },
});

const PROBE_DEFAULT_AUDIO = JSON.stringify({
  streams: [
    { codec_type: "audio", codec_name: "mp3", disposition: { default: 0 } },
    { codec_type: "audio", codec_name: "aac", disposition: { default: 1 } },
  ],
  format: { duration: "3.0", format_name: "matroska,webm" },
});

const PROBE_VIDEO_WITH_COVER = JSON.stringify({
  streams: [
    {
      codec_type: "video",
      codec_name: "h264",
      width: 1280,
      height: 720,
      avg_frame_rate: "30000/1001",
    },
    {
      codec_type: "video",
      codec_name: "mjpeg",
      width: 64,
      height: 64,
      avg_frame_rate: "90000/1",
      disposition: { attached_pic: 1 },
    },
    { codec_type: "audio", codec_name: "aac" },
  ],
  format: { duration: "2.5", format_name: "mov,mp4,m4a,3gp,3g2,mj2" },
});

/** 在临时目录里放一个假的 ffprobe，按给定 JSON 输出探测结果；传 script 可模拟失败。 */
function stubFFprobe(probeJson: string, script?: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vc-probe-"));
  const file = path.join(dir, "ffprobe");
  fs.writeFileSync(file, script ?? `#!/bin/sh\ncat <<'JSON'\n${probeJson}\nJSON\n`);
  fs.chmodSync(file, 0o755);
  return dir;
}

async function inspectAsset(
  context: TestContext,
  assetId: string,
  mime: string,
  probeJson: string,
  script?: string,
) {
  const site = await startSite((req) => {
    if (req.method === "GET" && req.path === `/api/v1/assets/${assetId}/download`) {
      return { body: Buffer.alloc(128, 3), contentType: mime };
    }
  });
  context.after(() => site.close());
  const config = tempConfig({ base: site.base, token: "test-token" });
  const probeDir = stubFFprobe(probeJson, script);
  context.after(() => fs.rmSync(config, { recursive: true, force: true }));
  context.after(() => fs.rmSync(probeDir, { recursive: true, force: true }));
  const result = await runCli(["canvas", "media", "inspect", "--asset", assetId, "--json"], {
    XDG_CONFIG_HOME: config,
    PATH: `${probeDir}:${process.env.PATH ?? ""}`,
  });
  return { result, site };
}

const canvas = {
  id: "c1",
  title: "测试画布",
  revision: 3,
  payload_json: {
    nodes: [
      {
        id: "n_v",
        type: "canvas",
        data: {
          kind: "video",
          label: "镜头1",
          activeOutputId: "o2",
          outputs: [
            { id: "o1", assetId: "11" },
            { id: "o2", assetId: "77" },
          ],
        },
      },
      { id: "n_empty", type: "canvas", data: { kind: "image", label: "空图片" } },
    ],
    edges: [],
  },
};

test("media inspect：按节点当前产物输出媒体技术摘要", async (context) => {
  const site = await startSite((req) => {
    if (req.method === "GET" && req.path === "/api/v1/canvas/c1") return ok(canvas);
    if (req.method === "GET" && req.path === "/api/v1/canvas/c1/media/77") {
      return { body: Buffer.alloc(321, 1), contentType: "video/mp4" };
    }
  });
  context.after(() => site.close());
  const config = tempConfig({ base: site.base, token: "test-token" });
  const probeDir = stubFFprobe(PROBE_VIDEO);
  context.after(() => fs.rmSync(config, { recursive: true, force: true }));
  context.after(() => fs.rmSync(probeDir, { recursive: true, force: true }));

  const result = await runCli(["canvas", "media", "inspect", "c1", "n_v", "--json"], {
    XDG_CONFIG_HOME: config,
    PATH: `${probeDir}:${process.env.PATH ?? ""}`,
  });
  assert.equal(result.code, 0, `${result.stdout} ${result.stderr}`);
  const data = JSON.parse(result.stdout).data;
  assert.equal(data.assetId, "77", "应探测 activeOutputId 指向的那一版");
  assert.equal(data.canvasId, "c1");
  assert.equal(data.nodeId, "n_v");
  assert.equal(data.mime, "video/mp4");
  assert.equal(data.sizeBytes, 321);
  assert.equal(data.kind, "video");
  assert.equal(data.width, 1280);
  assert.equal(data.height, 720);
  assert.equal(data.durationMs, 2500);
  assert.equal(data.fps, 29.97);
  assert.equal(data.videoCodec, "h264");
  assert.equal(data.audioCodec, "aac");
  assert.equal(data.hasVideo, true);
  assert.equal(data.hasAudio, true);
  assert.equal(data.playable, true);
  const paths = site.requests.map((req) => `${req.method} ${req.path}`);
  assert.deepEqual(paths, ["GET /api/v1/canvas/c1", "GET /api/v1/canvas/c1/media/77"]);
});

test("media inspect --asset：不依赖画布节点，按素材路径探测并支持图片", async (context) => {
  const site = await startSite((req) => {
    if (req.method === "GET" && req.path === "/api/v1/assets/88/download") {
      return { body: Buffer.alloc(12, 2), contentType: "image/png" };
    }
  });
  context.after(() => site.close());
  const config = tempConfig({ base: site.base, token: "test-token" });
  const probeDir = stubFFprobe(PROBE_IMAGE);
  context.after(() => fs.rmSync(config, { recursive: true, force: true }));
  context.after(() => fs.rmSync(probeDir, { recursive: true, force: true }));

  const result = await runCli(["canvas", "media", "inspect", "--asset", "88", "--json"], {
    XDG_CONFIG_HOME: config,
    PATH: `${probeDir}:${process.env.PATH ?? ""}`,
  });
  assert.equal(result.code, 0, `${result.stdout} ${result.stderr}`);
  const data = JSON.parse(result.stdout).data;
  assert.equal(data.assetId, "88");
  assert.equal(data.kind, "image");
  assert.equal(data.width, 64);
  assert.equal(data.height, 32);
  assert.equal(data.durationMs, null);
  assert.equal(data.fps, null);
  assert.equal(data.hasVideo, true);
  assert.equal(data.hasAudio, false);
  assert.equal(data.playable, true);
  assert.equal(data.canvasId, undefined);
  assert.equal(site.requests.length, 1);
  assert.equal(site.requests[0]?.path, "/api/v1/assets/88/download");
});

test("media inspect：本机没有 ffprobe 时给出明确安装提示", async (context) => {
  const site = await startSite((req) => {
    if (req.method === "GET" && req.path === "/api/v1/assets/89/download") {
      return { body: Buffer.alloc(8, 1), contentType: "video/mp4" };
    }
  });
  context.after(() => site.close());
  const config = tempConfig({ base: site.base, token: "test-token" });
  const emptyBin = fs.mkdtempSync(path.join(os.tmpdir(), "vc-empty-"));
  context.after(() => fs.rmSync(config, { recursive: true, force: true }));
  context.after(() => fs.rmSync(emptyBin, { recursive: true, force: true }));

  const result = await runCli(["canvas", "media", "inspect", "--asset", "89", "--json"], {
    XDG_CONFIG_HOME: config,
    PATH: emptyBin,
  });
  assert.equal(result.code, 1);
  const error = JSON.parse(result.stdout).error;
  assert.match(String(error.message), /FFprobe/);
  assert.match(String(error.message), /安装/);
});

test("media inspect：节点没有已确认素材时返回用法错误", async (context) => {
  const site = await startSite((req) => {
    if (req.method === "GET" && req.path === "/api/v1/canvas/c1") return ok(canvas);
  });
  context.after(() => site.close());
  const config = tempConfig({ base: site.base, token: "test-token" });
  context.after(() => fs.rmSync(config, { recursive: true, force: true }));

  const result = await runCli(["canvas", "media", "inspect", "c1", "n_empty"], {
    XDG_CONFIG_HOME: config,
  });
  assert.equal(result.code, 2);
  assert.match(result.stderr, /没有可读的已确认素材/);
});

test("media inspect：音频封面独立标记，不当成视频流", async (context) => {
  const { result } = await inspectAsset(context, "101", "audio/mpeg", PROBE_AUDIO_COVER);
  assert.equal(result.code, 0, `${result.stdout} ${result.stderr}`);
  const data = JSON.parse(result.stdout).data;
  assert.equal(data.kind, "audio");
  assert.equal(data.width, 0);
  assert.equal(data.height, 0);
  assert.equal(data.durationMs, 2000);
  assert.equal(data.fps, null);
  assert.equal(data.videoCodec, null);
  assert.equal(data.audioCodec, "mp3");
  assert.equal(data.hasVideo, false);
  assert.equal(data.hasAudio, true);
  assert.equal(data.hasCover, true);
  assert.equal(data.playable, true);
});

test("media inspect：仅有音轨的视频容器不可按视频播放", async (context) => {
  const { result } = await inspectAsset(context, "102", "video/mp4", PROBE_AUDIO_ONLY_VIDEO);
  assert.equal(result.code, 0, `${result.stdout} ${result.stderr}`);
  const data = JSON.parse(result.stdout).data;
  assert.equal(data.kind, "video");
  assert.equal(data.width, 0);
  assert.equal(data.height, 0);
  assert.equal(data.durationMs, 2000);
  assert.equal(data.videoCodec, null);
  assert.equal(data.audioCodec, "aac");
  assert.equal(data.hasVideo, false);
  assert.equal(data.hasAudio, true);
  assert.equal(data.hasCover, false);
  assert.equal(data.playable, false);
});

test("media inspect：多音轨优先默认音轨", async (context) => {
  const { result } = await inspectAsset(context, "103", "audio/mpeg", PROBE_DEFAULT_AUDIO);
  assert.equal(result.code, 0, `${result.stdout} ${result.stderr}`);
  const data = JSON.parse(result.stdout).data;
  assert.equal(data.kind, "audio");
  assert.equal(data.audioCodec, "aac");
  assert.equal(data.durationMs, 3000);
  assert.equal(data.playable, true);
});

test("media inspect：真实视频流与封面并存时取真实视频并单独标记封面", async (context) => {
  const { result } = await inspectAsset(context, "104", "video/mp4", PROBE_VIDEO_WITH_COVER);
  assert.equal(result.code, 0, `${result.stdout} ${result.stderr}`);
  const data = JSON.parse(result.stdout).data;
  assert.equal(data.kind, "video");
  assert.equal(data.width, 1280);
  assert.equal(data.height, 720);
  assert.equal(data.fps, 29.97);
  assert.equal(data.videoCodec, "h264");
  assert.equal(data.hasVideo, true);
  assert.equal(data.hasAudio, true);
  assert.equal(data.hasCover, true);
  assert.equal(data.playable, true);
});

test("media inspect：探测结果没有媒体流时不可播放", async (context) => {
  const { result } = await inspectAsset(context, "105", "video/mp4", "{}", undefined);
  assert.equal(result.code, 0, `${result.stdout} ${result.stderr}`);
  const data = JSON.parse(result.stdout).data;
  assert.equal(data.kind, "video");
  assert.equal(data.playable, false);
  assert.equal(data.hasVideo, false);
  assert.equal(data.hasAudio, false);
});

test("media inspect：ffprobe 报错时只依据探测结果标记不可播放", async (context) => {
  const { result } = await inspectAsset(
    context,
    "106",
    "video/mp4",
    "{}",
    '#!/bin/sh\necho "Invalid data found when processing input" >&2\nexit 1\n',
  );
  assert.equal(result.code, 0, `${result.stdout} ${result.stderr}`);
  const data = JSON.parse(result.stdout).data;
  assert.equal(data.kind, "video");
  assert.equal(data.playable, false);
  assert.equal(data.hasVideo, false);
  assert.equal(data.hasAudio, false);
  assert.equal(data.hasCover, false);
  assert.match(String(data.probeError), /媒体探测失败/);
});

test("media inspect：按前端规则选择导入版本、处理显式未选择与旧画布兜底", async (context) => {
  const selectionCanvas = {
    id: "c1",
    title: "测试画布",
    revision: 3,
    payload_json: {
      nodes: [
        {
          id: "imported",
          type: "canvas",
          data: {
            kind: "video",
            label: "导入",
            importedOutputs: [{ id: "imp", assetId: "55" }],
            outputs: [{ id: "o1", assetId: "77" }],
            activeOutputId: "imp",
          },
        },
        {
          id: "imported_last",
          type: "canvas",
          data: {
            kind: "video",
            label: "导入末版",
            importedOutputs: [
              { id: "imp1", assetId: "55" },
              { id: "imp2", assetId: "78" },
            ],
          },
        },
        {
          id: "none",
          type: "canvas",
          data: {
            kind: "video",
            label: "未选择",
            outputs: [{ id: "o1", assetId: "77" }],
            outputSelection: "none",
          },
        },
        {
          id: "legacy",
          type: "canvas",
          data: { kind: "video", label: "旧画布", src: "/files/66.mp4", assetId: "66" },
        },
        {
          id: "stale",
          type: "canvas",
          data: {
            kind: "video",
            label: "过期镜像",
            outputs: [{ id: "o1", assetId: "77" }],
            activeOutputId: "gone",
            assetId: "99",
          },
        },
        {
          id: "local",
          type: "canvas",
          data: {
            kind: "video",
            label: "未确认",
            outputs: [{ id: "local" }],
            activeOutputId: "local",
            assetId: "99",
          },
        },
      ],
      edges: [],
    },
  };
  const site = await startSite((req) => {
    if (req.method === "GET" && req.path === "/api/v1/canvas/c1") return ok(selectionCanvas);
    if (req.method === "GET" && req.path.startsWith("/api/v1/canvas/c1/media/")) {
      return { body: Buffer.alloc(64, 4), contentType: "video/mp4" };
    }
  });
  context.after(() => site.close());
  const config = tempConfig({ base: site.base, token: "test-token" });
  const probeDir = stubFFprobe(PROBE_VIDEO);
  context.after(() => fs.rmSync(config, { recursive: true, force: true }));
  context.after(() => fs.rmSync(probeDir, { recursive: true, force: true }));
  const env = {
    XDG_CONFIG_HOME: config,
    PATH: `${probeDir}:${process.env.PATH ?? ""}`,
  };

  for (const [nodeId, assetId] of [
    ["imported", "55"],
    ["imported_last", "78"],
    ["legacy", "66"],
    ["stale", "77"],
  ]) {
    const result = await runCli(["canvas", "media", "inspect", "c1", nodeId, "--json"], env);
    assert.equal(result.code, 0, `${nodeId}: ${result.stdout} ${result.stderr}`);
    const data = JSON.parse(result.stdout).data;
    assert.equal(data.assetId, assetId, nodeId);
    assert.equal(data.nodeId, nodeId);
  }
  for (const nodeId of ["none", "local"]) {
    const result = await runCli(["canvas", "media", "inspect", "c1", nodeId], env);
    assert.equal(result.code, 2, nodeId);
    assert.match(result.stderr, /没有可读的已确认素材/, nodeId);
  }
  assert.deepEqual(
    site.requests.filter(({ path }) => path.includes("/media/")).map(({ path }) => path),
    [
      "/api/v1/canvas/c1/media/55",
      "/api/v1/canvas/c1/media/78",
      "/api/v1/canvas/c1/media/66",
      "/api/v1/canvas/c1/media/77",
    ],
  );
});

test("media inspect：限制探测协议、隐藏工具错误详情并清理临时文件", async (context) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vc-check-"));
  context.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const marker = path.join(dir, "args");
  const { result } = await inspectAsset(
    context,
    "107",
    "audio/mpeg",
    "{}",
    `#!/bin/sh
printf '%s\\n' "$@" > "${marker}"
echo private-detail >&2
exit 1
`,
  );
  assert.equal(result.code, 0);
  assert.doesNotMatch(result.stdout + result.stderr, /private-detail/);
  const args = fs.readFileSync(marker, "utf8").trim().split("\n");
  assert.ok(args.includes("-protocol_whitelist"));
  assert.equal(args[args.indexOf("-protocol_whitelist") + 1], "file");
  assert.equal(fs.existsSync(path.dirname(args.at(-1)!)), false);
});

test("media inspect：英文摘要支持画布授权与大编号，拒绝混用参数", async (context) => {
  const asset = "18446744073709551615";
  const site = await startSite((req) => {
    if (req.path === "/api/v1/canvas/c1/media/" + asset)
      return { body: Buffer.alloc(20, 1), contentType: "video/mp4" };
  });
  context.after(() => site.close());
  const config = tempConfig({ base: site.base, token: "test-token" });
  const dir = stubFFprobe(PROBE_VIDEO);
  context.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  context.after(() => fs.rmSync(config, { recursive: true, force: true }));
  const env = {
    XDG_CONFIG_HOME: config,
    VC_LOCALE: "en-US",
    PATH: dir + path.delimiter + process.env.PATH,
  };
  const cmd = ["canvas", "media", "inspect"];
  const result = await runCli([...cmd, "--asset", asset, "--canvas", "c1"], env);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Resolution.*1280×720/);
  assert.match(result.stdout, /18446744073709551615/);
  for (const args of [
    ["c1", "n_v", "--canvas", "c2"],
    ["--asset", "18446744073709551616"],
  ]) {
    assert.equal((await runCli([...cmd, ...args], env)).code, 2);
  }
  assert.equal(site.requests.length, 1);
});
