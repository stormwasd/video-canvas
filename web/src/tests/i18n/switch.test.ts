import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";

import { getCurrentLocale, setCurrentLocale } from "@/i18n/current";
import { i18n, initI18n, readStoredLocale, switchLocale, syncWithAccount } from "@/i18n";
import { LOCALE_STORAGE_KEY } from "@/i18n/locale";

// bun 的测试环境没有 localStorage，给一个内存版
const store = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage;

beforeAll(async () => {
  // 英文浏览器、本地没选过：启动就是英文
  await initI18n(["en-US", "en"]);
});

beforeEach(() => store.clear());

// 所有测试文件跑在同一个进程里：结束后切回中文，别影响按中文断言的组件测试
afterAll(async () => {
  await i18n.changeLanguage("zh-CN");
  setCurrentLocale("zh-CN");
});

test("启动时按浏览器语言选英文，且加载了对应的翻译", () => {
  expect(i18n.language).toBe("en-US");
  expect(getCurrentLocale()).toBe("en-US");
  expect(i18n.t("common:brand.name")).toBe("Kule");
});

describe("switchLocale：用户手动切换", () => {
  test("立即生效、记到本地，已登录时同步到账号", async () => {
    const save = mock(async () => {});
    await switchLocale("zh-CN", { loggedIn: () => true, saveToAccount: save });
    expect(i18n.t("common:brand.name")).toBe("连镜");
    expect(getCurrentLocale()).toBe("zh-CN");
    expect(store.get(LOCALE_STORAGE_KEY)).toBe("zh-CN");
    expect(save).toHaveBeenCalledWith("zh-CN");
  });

  test("未登录时只记本地，不调接口", async () => {
    const save = mock(async () => {});
    await switchLocale("en-US", { loggedIn: () => false, saveToAccount: save });
    expect(readStoredLocale()).toBe("en-US");
    expect(save).not.toHaveBeenCalled();
  });

  test("同步到账号失败：不抛错，本地切换照样有效", async () => {
    const warn = console.warn;
    console.warn = () => {};
    try {
      await switchLocale("zh-CN", {
        loggedIn: () => true,
        saveToAccount: async () => {
          throw new Error("network");
        },
      });
    } finally {
      console.warn = warn;
    }
    expect(i18n.language).toBe("zh-CN");
    expect(readStoredLocale()).toBe("zh-CN");
  });
});

describe("syncWithAccount：登录后对账", () => {
  test("账号里是英文：切到英文并记到本地，不再推送", async () => {
    await i18n.changeLanguage("zh-CN");
    const save = mock(async () => {});
    await syncWithAccount("en-US", { saveToAccount: save });
    expect(i18n.language).toBe("en-US");
    expect(getCurrentLocale()).toBe("en-US");
    expect(readStoredLocale()).toBe("en-US");
    expect(save).not.toHaveBeenCalled();
  });

  test("账号为空、本地手动选过：推到账号，界面不变", async () => {
    store.set(LOCALE_STORAGE_KEY, "zh-CN");
    await i18n.changeLanguage("zh-CN");
    const save = mock(async () => {});
    await syncWithAccount("", { saveToAccount: save });
    expect(save).toHaveBeenCalledWith("zh-CN");
    expect(i18n.language).toBe("zh-CN");
  });

  test("两边都为空：什么都不写", async () => {
    const save = mock(async () => {});
    await syncWithAccount("", { saveToAccount: save });
    expect(save).not.toHaveBeenCalled();
    expect(readStoredLocale()).toBeNull();
  });
});
