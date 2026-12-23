import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { hasPty, ok, runInPty, startSite, tempConfig } from "./helpers/site.ts";

const video = { id: "v", position: { x: 100, y: 50 }, data: { kind: "video" } };
const group = { id: "g", type: "group", position: { x: -40, y: -90 }, width: 800, height: 500 };
for (const example of [
  { name: "默认横屏视频按宽 576 预留间距", nodes: [video], want: { x: 796, y: 50 } },
  {
    name: "竖屏视频和负坐标",
    nodes: [
      {
        ...video,
        position: { x: -800, y: -55 },
        data: { kind: "video", params: { ratio: "9:16" } },
      },
    ],
    want: { x: -356, y: -55 },
  },
  {
    name: "实测画幅优先于生成参数",
    nodes: [{ ...video, data: { kind: "image", mediaAspect: 2, params: { aspect_ratio: "1:1" } } }],
    want: { x: 868, y: 50 },
  },
  {
    name: "组按组框计算，忽略成员的局部坐标",
    nodes: [group, { ...video, parentId: "g", position: { x: 500, y: 110 } }],
    want: { x: 880, y: -90 },
  },
  { name: "空画布从原点开始", nodes: [], want: { x: 0, y: 0 } },
  { name: "显式坐标原样提交", nodes: [video], want: { x: 20, y: 30 }, at: "20,30" },
]) {
  test(
    "协作新增节点：" + example.name,
    { skip: !hasPty && "需要 python3 造 pty" },
    async (context) => {
      const site = await startSite(({ method, path, body }) => {
        if (method === "GET" && path.endsWith("/collaboration"))
          return ok({
            epoch: 3,
            role: "editor",
            canvas: { id: "c1", revision: 7, payload_json: { nodes: example.nodes, edges: [] } },
          });
        if (path.endsWith("/me")) return ok({ id: 1 });
        if (path.endsWith("/collaboration/ops"))
          return ok({ opId: body.opId, epoch: 3, revision: 8 });
      });
      context.after(() => site.close());
      const root = tempConfig({ base: site.base, token: "t" });
      context.after(() => fs.rmSync(root, { recursive: true, force: true }));
      const result = await runInPty(
        [
          "canvas",
          "node",
          "add",
          "c1",
          "--kind",
          "image",
          ...(example.at ? ["--at", example.at] : []),
        ],
        { XDG_CONFIG_HOME: root },
        "yes",
      );
      assert.equal(result.code, 0, result.stdout + result.stderr);
      const writes = site.requests.filter(
        ({ method, path }) => method === "POST" && path.endsWith("/collaboration/ops"),
      );
      assert.equal(writes.length, 1);
      assert.deepEqual(writes[0]?.body.changes[0].value.position, example.want);
    },
  );
}
