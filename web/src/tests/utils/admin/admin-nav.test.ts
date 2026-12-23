import { describe, expect, test } from "bun:test";

import { ADMIN_NAV, findNav } from "@/pages/admin/admin-nav";

describe("后台导航", () => {
  test("“系统设置”分组下，存储配置之后依次是图片服务、注册设置、定价设置、邮件服务、公告、登录页展示、版本与升级", () => {
    const group = ADMIN_NAV.find((item) => item.label === "settings");
    expect(group?.items.map((item) => [item.to, item.label])).toEqual([
      ["settings/storage", "storage"],
      ["settings/image-processor", "imageProcessor"],
      ["settings/register", "register"],
      ["settings/pricing", "pricing"],
      ["settings/email", "email"],
      ["settings/announcements", "announcements"],
      ["settings/showcase", "showcase"],
      ["settings/version", "version"],
    ]);
  });

  test("侧栏不再有环节技能入口", () => {
    const items = ADMIN_NAV.flatMap((group) => group.items);
    expect(items.some((item) => item.to === "agent/steps")).toBe(false);
  });

  test("findNav 能认出公告页，图标不与其他菜单项重复", () => {
    const found = findNav("/admin/settings/announcements");
    expect(found?.group.label).toBe("settings");
    expect(found?.item.label).toBe("announcements");
    const items = ADMIN_NAV.flatMap((group) => group.items);
    expect(items.filter((item) => item.icon === found?.item.icon)).toHaveLength(1);
  });

  test("findNav 能认出存储配置页，面包屑显示所属分组与页面名", () => {
    const found = findNav("/admin/settings/storage");
    expect(found?.group.label).toBe("settings");
    expect(found?.item.label).toBe("storage");
  });

  test("findNav 能认出图片服务页", () => {
    expect(findNav("/admin/settings/image-processor")?.item.label).toBe("imageProcessor");
  });

  test("findNav 能认出定价设置页，图标不与其他菜单项重复", () => {
    const found = findNav("/admin/settings/pricing");
    expect(found?.group.label).toBe("settings");
    expect(found?.item.label).toBe("pricing");
    const items = ADMIN_NAV.flatMap((group) => group.items);
    expect(items.filter((item) => item.icon === found?.item.icon)).toHaveLength(1);
  });

  test("findNav 能认出版本与升级页", () => {
    expect(findNav("/admin/settings/version")?.item.label).toBe("version");
  });

  test("AI 配置按菜单名称字数从少到多排列", () => {
    const group = ADMIN_NAV.find((item) => item.label === "ai");
    expect(group?.items.map((item) => [item.to, item.label])).toEqual([
      ["ai/overview", "overview"],
      ["ai/plugins", "plugins"],
      ["agent/skills", "skills"],
      ["ai/queue", "queue"],
      ["ai/channels", "channels"],
      ["agent/runs", "runs"],
      ["agent/tokens", "tokens"],
    ]);
    expect(ADMIN_NAV.some((item) => item.label === "Agent")).toBe(false);
  });

  test("短剧工作室是一级分组，包含短剧预设和短剧提示词", () => {
    const group = ADMIN_NAV.find((item) => item.label === "drama");
    expect(group?.items.map((item) => [item.to, item.label])).toEqual([
      ["drama-presets", "dramaPresets"],
      ["drama-prompt-presets", "dramaPrompts"],
    ]);
    expect(findNav("/admin/drama-presets")?.group.label).toBe("drama");
    expect(findNav("/admin/drama-prompt-presets")?.group.label).toBe("drama");
  });

  test("技能页的面包屑落在 AI 配置分组下，路径不变", () => {
    const found = findNav("/admin/agent/skills");
    expect(found?.group.label).toBe("ai");
    expect(found?.item.label).toBe("skills");
  });

  test("运行记录页的面包屑落在 AI 配置分组下", () => {
    const found = findNav("/admin/agent/runs");
    expect(found?.group.label).toBe("ai");
    expect(found?.item.label).toBe("runs");
  });

  test("运行记录菜单项在模型渠道之后、分析令牌之前，图标不重复", () => {
    const items = ADMIN_NAV.flatMap((group) => group.items);
    const index = items.findIndex((item) => item.to === "agent/runs");
    expect(items[index - 1]?.to).toBe("ai/channels");
    expect(items[index + 1]?.to).toBe("agent/tokens");
    const icon = items[index]?.icon;
    expect(items.filter((item) => item.icon === icon)).toHaveLength(1);
  });

  test("后台侧栏不显示命令行入口", () => {
    const items = ADMIN_NAV.flatMap((group) => group.items);
    expect(items.some((item) => item.to === "cli")).toBe(false);
  });

  test("分析令牌页的面包屑落在 AI 配置分组下", () => {
    const found = findNav("/admin/agent/tokens");
    expect(found?.group.label).toBe("ai");
    expect(found?.item.label).toBe("tokens");
  });

  test("任务队列页的面包屑落在 AI 配置分组下", () => {
    const found = findNav("/admin/ai/queue");
    expect(found?.group.label).toBe("ai");
    expect(found?.item.label).toBe("queue");
  });

  test("模型渠道页的面包屑", () => {
    const found = findNav("/admin/ai/channels");
    expect(found?.group.label).toBe("ai");
    expect(found?.item.label).toBe("channels");
    expect(findNav("/admin/ai/models")).toBeNull();
    expect(findNav("/admin/unknown")).toBeNull();
  });

  test("“用户”分组末尾是使用记录，“日志管理”分组只有操作审计", () => {
    const users = ADMIN_NAV.find((item) => item.label === "users");
    expect(users?.items.map((item) => [item.to, item.label])).toEqual([
      ["users", "userManagement"],
      ["payment", "payment"],
      ["usage", "usage"],
    ]);
    const logs = ADMIN_NAV.find((item) => item.label === "logs");
    expect(logs?.items.map((item) => [item.to, item.label])).toEqual([["logs/audits", "audits"]]);
  });

  test("访问使用记录不会高亮用户管理，面包屑落在对应分组", () => {
    const usage = findNav("/admin/usage");
    expect(usage?.group.label).toBe("users");
    expect(usage?.item.label).toBe("usage");
    expect(findNav("/admin/users")?.item.label).toBe("userManagement");
    const audits = findNav("/admin/logs/audits");
    expect(audits?.group.label).toBe("logs");
    expect(audits?.item.label).toBe("audits");
  });
});
