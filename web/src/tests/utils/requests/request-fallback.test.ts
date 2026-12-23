import { afterEach, describe, expect, test } from "bun:test";
import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import i18n from "i18next";

import instance, { ApiError } from "@/utils/requests/request";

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
afterEach(async () => {
  instance.defaults.adapter = original;
  await i18n.changeLanguage("zh-CN");
});

type Fail = (config: InternalAxiosRequestConfig) => never;

/** 让请求按给定方式失败，返回拦截器抛出的错误（silent 不弹 toast） */
async function failWith(fail: Fail): Promise<ApiError> {
  instance.defaults.adapter = async (config: InternalAxiosRequestConfig) => fail(config);
  try {
    await instance.get("/x", { silent: true });
  } catch (error) {
    return error as ApiError;
  }
  throw new Error("请求应该失败");
}

const notFound: Fail = (config) => {
  throw new AxiosError("Not Found", "ERR_BAD_REQUEST", config, null, {
    data: "<html>404</html>",
    status: 404,
    statusText: "Not Found",
    headers: {},
    config,
  });
};
const offline: Fail = (config) => {
  throw new AxiosError("Network Error", "ERR_NETWORK", config);
};
const timeout: Fail = (config) => {
  throw new AxiosError("timeout", "ECONNABORTED", config);
};
const broken: Fail = () => {
  throw new TypeError("boom");
};

describe("请求失败的兜底文案跟随界面语言", () => {
  test("英文界面：404 / 网络断开 / 超时 / 未知错误都是英文", async () => {
    await i18n.changeLanguage("en-US");
    expect((await failWith(notFound)).message).toBe("Request failed");
    expect((await failWith(offline)).message).toBe(
      "Network error. Check that the backend service is running.",
    );
    expect((await failWith(timeout)).message).toBe("Request timed out");
    expect((await failWith(broken)).message).toBe("Request failed");
  });

  test("中文界面：文案和原来一致", async () => {
    expect((await failWith(notFound)).message).toBe("请求失败");
    expect((await failWith(offline)).message).toBe("网络异常，请检查后端服务");
    expect((await failWith(timeout)).message).toBe("请求超时");
  });

  test("错误码不受语言影响", async () => {
    await i18n.changeLanguage("en-US");
    expect((await failWith(notFound)).code).toBe("HTTP_404");
    expect((await failWith(offline)).code).toBe("NETWORK_ERROR");
    expect((await failWith(timeout)).code).toBe("TIMEOUT");
  });
});
