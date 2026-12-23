import { expect, spyOn, test } from "bun:test";
import i18n from "i18next";
import { I18nextProvider } from "react-i18next";

import type { QueueOverview } from "@/api/admin/queue/type";
import { installDom } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

test("任务队列在已加载数据上切换语言，更新状态、时长和只读提示", async () => {
  const dom = await installDom();
  const { default: QueuePage } = await import("@/pages/admin/ai/queue");
  const locale = i18n.cloneInstance({ lng: "zh-CN" });
  await locale.changeLanguage("zh-CN");
  const overview: QueueOverview = {
    queue: {
      paused: true,
      concurrency: 16,
      hard_cap: 64,
      counts: { waiting: 2, running: 0, retryable: 0, discarded_1h: 0 },
    },
    channels: [
      {
        key: "a",
        name: "自定义渠道",
        occupied: 1,
        max_running: 0,
        waiting: 2,
        oldest_wait_sec: 47,
      },
    ],
    instances: [],
  };
  const get = spyOn(service, "get").mockImplementation(
    async (path) => (path.endsWith("/overview") ? overview : []) as never,
  );
  const view = await dom.mount(
    <I18nextProvider i18n={locale}>
      <QueuePage />
    </I18nextProvider>,
  );
  try {
    expect(view.container.textContent).toContain("任务队列");
    expect(view.container.textContent).toContain("47 秒");
    await dom.act(() => locale.changeLanguage("en-US").then(() => undefined));
    for (const label of [
      "Task queue",
      "Open River UI",
      "Generation tasks",
      "Paused",
      "Resume",
      "Channel occupancy",
      "1 / Unlimited",
      "2 waiting",
      "47s",
      "No tasks in the last hour",
      "No worker instances",
      "自定义渠道",
    ]) {
      expect(view.container.textContent).toContain(label);
    }
    expect(view.container.querySelector('[aria-label="Refresh"]')).not.toBeNull();
  } finally {
    await view.unmount();
    get.mockRestore();
    dom.restore();
  }
});
