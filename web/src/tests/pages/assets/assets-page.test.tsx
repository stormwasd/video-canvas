import { describe, expect, test } from "bun:test";
import i18n from "i18next";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";

import AssetsPage from "@/pages/assets";

const html = renderToStaticMarkup(
  <MemoryRouter initialEntries={["/assets?tab=official"]}>
    <AssetsPage />
  </MemoryRouter>,
);

describe("资产页头部", () => {
  test("英文个人资产库显示本地化的备案操作", async () => {
    const { installDom } = await import("@/tests/helpers/dom");
    const { spyOn } = await import("bun:test");
    const { default: service } = await import("@/utils/requests/service");
    const dom = await installDom();
    const get = spyOn(service, "get").mockResolvedValue({ items: [], total: 0 });
    const previous = i18n.language;
    try {
      const view = await dom.mount(
        <MemoryRouter initialEntries={["/assets?tab=library"]}>
          <AssetsPage />
        </MemoryRouter>,
      );
      try {
        expect(view.container.textContent).toContain("批量备案");
        await dom.act(async () => {
          await i18n.changeLanguage("en-US");
        });
        expect(view.container.textContent).toContain("Batch filing");
      } finally {
        await view.unmount();
      }
    } finally {
      await i18n.changeLanguage(previous);
      get.mockRestore();
      dom.restore();
    }
  });

  test("标题上方的留白收紧：桌面端 20px，不再是 40px", () => {
    expect(html).toContain("md:pt-5");
    expect(html).not.toContain("md:pt-10");
  });

  test("范围页签用大一档的 track 外观", () => {
    expect(html).toContain('aria-label="资产范围"');
    expect(html).toContain("h-8!");
    expect(html).toContain("text-[14px]");
  });
});

describe("真人库页签", () => {
  async function mountPage(entry: string, response: unknown) {
    const { installDom } = await import("@/tests/helpers/dom");
    const { spyOn } = await import("bun:test");
    const { default: service } = await import("@/utils/requests/service");
    const dom = await installDom();
    const get = spyOn(service, "get").mockImplementation(async (url) =>
      url === "/virtual-humans" ? (response as never) : ([] as never),
    );
    const view = await dom.mount(
      <MemoryRouter initialEntries={[entry]}>
        <AssetsPage />
      </MemoryRouter>,
    );
    const tabs = () =>
      [...view.container.querySelectorAll('[aria-label="资产范围"] button')].map((item) =>
        item.textContent?.trim(),
      );
    return {
      tabs,
      cleanup: async () => {
        await view.unmount();
        get.mockRestore();
        dom.restore();
      },
    };
  }

  test("管理员没配置虚拟人像库时不显示，旧链接回到生成历史", async () => {
    const page = await mountPage("/assets?tab=humans", {
      items: [],
      filing_ready: false,
      filing_channels: [],
    });
    try {
      expect(page.tabs()).toEqual(["生成历史", "个人资产库", "音色库"]);
    } finally {
      await page.cleanup();
    }
  });

  test("配置好后照常显示", async () => {
    const page = await mountPage("/assets", {
      items: [],
      filing_ready: true,
      filing_channels: [{ key: "ark", site: "cn-beijing" }],
    });
    try {
      expect(page.tabs()).toEqual(["生成历史", "个人资产库", "音色库", "真人库"]);
    } finally {
      await page.cleanup();
    }
  });
});
