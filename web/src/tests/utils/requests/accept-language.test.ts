import { afterEach, expect, test } from "bun:test";
import type { InternalAxiosRequestConfig } from "axios";

import { getCurrentLocale, onLocaleChange, setCurrentLocale } from "@/i18n/current";
import instance from "@/utils/requests/request";

// 请求拦截器会读登录令牌，bun 的测试环境没有 localStorage，给一个空的
if (typeof globalThis.localStorage === "undefined") {
  const store = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  } as Storage;
}

const original = instance.defaults.adapter;
afterEach(() => {
  instance.defaults.adapter = original;
  setCurrentLocale("zh-CN");
});

/** 发一个请求，返回它带的 Accept-Language */
async function sentLanguage() {
  let header: unknown;
  instance.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    header = config.headers.get("Accept-Language");
    return {
      data: { code: 0, msg: "success", data: null },
      status: 200,
      statusText: "OK",
      headers: {},
      config,
    };
  };
  await instance.get("/ping");
  return header;
}

test("每个请求都带上当前界面语言，后端据此返回对应语言的错误", async () => {
  setCurrentLocale("en-US");
  expect(await sentLanguage()).toBe("en-US");
  setCurrentLocale("zh-CN");
  expect(await sentLanguage()).toBe("zh-CN");
});

test("切换语言会通知订阅者，取消订阅后不再通知", () => {
  const seen: string[] = [];
  const off = onLocaleChange((locale) => seen.push(locale));
  setCurrentLocale("en-US");
  setCurrentLocale("en-US"); // 没变化不通知
  off();
  setCurrentLocale("zh-CN");
  expect(seen).toEqual(["en-US"]);
  expect(getCurrentLocale()).toBe("zh-CN");
});
