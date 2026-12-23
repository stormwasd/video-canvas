import { execFileSync } from "node:child_process";
import { expect, test } from "bun:test";

// 独立进程渲染，避免测试进程里其他已卸载组件的 i18n 订阅收到语言切换事件。
const renderImageEntry = `
import "./src/tests/setup/i18n.ts";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18n from "i18next";
import { NodeFillActions } from "@/components/canvas-editor/node-fill-actions";
import { ParamRow } from "@/components/canvas/video-param-panel";
import { NODE_META } from "@/constants/canvas/node-library";
import { defaultCapabilities } from "@/utils/admin/model-template";
import { openParams, paramSummary } from "@/utils/tasks/capabilities";

await i18n.changeLanguage(process.env.VC_TEST_LOCALE);
const caps = defaultCapabilities("image");
const markup = renderToStaticMarkup(createElement(Fragment, null,
  NODE_META.get("image")?.placeholder,
  createElement(NodeFillActions, {
    id: "image",
    actions: { pickFile() {}, pickAsset() {} },
  }),
  ...openParams(caps).map((field) => createElement(ParamRow, {
    key: field.name,
    field,
    params: {},
    onChange() {},
  })),
));
process.stdout.write(JSON.stringify({
  markup,
  countSummary: paramSummary(caps, { count: 2 }),
  autoSummary: paramSummary(caps, { aspect_ratio: "Auto" }),
}));
`;

function renderFor(locale: "zh-CN" | "en-US") {
  return JSON.parse(
    execFileSync(process.execPath, ["-e", renderImageEntry], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { ...process.env, VC_TEST_LOCALE: locale },
    }),
  ) as { markup: string; countSummary: string; autoSummary: string };
}

test("图片生成入口和参数使用当前语言，切换时沿用原有模型配置", () => {
  const english = renderFor("en-US");
  for (const text of [
    "Describe the image",
    "Upload",
    "Asset library",
    "Aspect ratio",
    "Resolution",
    "Output count",
    "Auto",
    "1 image",
    "2 images",
  ]) {
    expect(english.markup).toContain(text);
  }
  expect(english.markup).not.toMatch(/[\p{Script=Han}]/u);
  expect(english.countSummary).toBe("1:1 · 1K · 2 images");

  const chinese = renderFor("zh-CN");
  for (const text of [
    "描述你想生成的图片",
    "上传",
    "素材库",
    "比例",
    "清晰度",
    "生成数量",
    "自动",
    "1张",
  ]) {
    expect(chinese.markup).toContain(text);
  }
  expect(chinese.autoSummary).toBe("自动 · 1K · 1张");
});
