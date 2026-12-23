import { afterAll, beforeAll, expect, test } from "bun:test";
import i18n from "i18next";
import { I18nextProvider } from "react-i18next";

import type { LocalDefaultNotice as LocalDefaultNoticeComponent } from "@/pages/admin/storage/default-card";
import { installDom, type DomEnv } from "@/tests/helpers/dom";

let dom: DomEnv;
let LocalDefaultNotice: typeof LocalDefaultNoticeComponent;

beforeAll(async () => {
  dom = await installDom();
  LocalDefaultNotice = (await import("@/pages/admin/storage/default-card")).LocalDefaultNotice;
});

afterAll(() => dom?.restore());

test("存储提示随界面语言切换", async () => {
  const locale = i18n.cloneInstance({ lng: "zh-CN" });
  await locale.changeLanguage("zh-CN");
  const page = await dom.mount(
    <I18nextProvider i18n={locale}>
      <LocalDefaultNotice />
    </I18nextProvider>,
  );
  try {
    expect(page.container.textContent).toContain("当前默认是本地磁盘。");
    await dom.act(async () => {
      await locale.changeLanguage("en-US");
    });
    expect(page.container.textContent).toContain("Local disk is the current default.");
  } finally {
    await page.unmount();
  }
});
