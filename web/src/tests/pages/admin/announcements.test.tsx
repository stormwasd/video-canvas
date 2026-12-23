import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import i18n from "i18next";
import { I18nextProvider } from "react-i18next";

import type { AnnouncementAdminItem } from "@/api/admin/announcement/type";
import { installDom, type DomEnv } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

let dom: DomEnv;
let AnnouncementsSettingsPage: typeof import("@/pages/admin/settings/announcements").default;

beforeAll(async () => {
  dom = await installDom();
  AnnouncementsSettingsPage = (await import("@/pages/admin/settings/announcements")).default;
});

afterAll(() => dom?.restore());

test("切换英文后更新公告页面与列表操作，公告原文保留", async () => {
  const locale = i18n.cloneInstance({ lng: "zh-CN" });
  await locale.changeLanguage("zh-CN");
  const item: AnnouncementAdminItem = {
    id: 1,
    title: "停机维护",
    enabled: true,
    starts_at: null,
    ends_at: null,
    sort: 0,
    status: "live",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
  const get = spyOn(service, "get").mockResolvedValue({ items: [item] });
  const page = await dom.mount(
    <I18nextProvider i18n={locale}>
      <AnnouncementsSettingsPage />
    </I18nextProvider>,
  );

  try {
    expect(page.container.querySelector("h1")?.textContent).toBe("公告");
    await dom.act(() => locale.changeLanguage("en-US").then(() => undefined));
    expect(page.container.querySelector("h1")?.textContent).toBe("Announcements");
    expect(page.container.querySelector('[aria-label="Drag to reorder"]')).not.toBeNull();
    expect(page.container.textContent).toContain(item.title);
  } finally {
    await page.unmount();
    get.mockRestore();
  }
});
