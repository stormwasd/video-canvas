import { expect, test } from "bun:test";
import i18n from "i18next";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";

import { KindTag } from "@/pages/admin/ai/kind";
import { actionView, auditActorView } from "@/utils/admin/log-rules";

test("后台英文显示插件元数据、能力标签和审计动作", async () => {
  const english = i18n.cloneInstance({ lng: "en-US" });
  await english.changeLanguage("en-US");
  const html = renderToStaticMarkup(
    <I18nextProvider i18n={english}>
      <KindTag kind="image" />
    </I18nextProvider>,
  );
  expect(html).toContain("Image");
  expect(english.t("admin:ai.builtin")).toBe("Built-in");
  expect(english.t("admin:ai.sync")).toBe("Sync");
  expect(english.t("admin:ai.unused")).toBe("Unused");
  expect(actionView("plugin.upload", english.getFixedT("en-US", "admin")).label).toBe(
    "Uploaded a plugin version",
  );
  expect(auditActorView(0, "", english.getFixedT("en-US", "admin")).name).toBe("System");
});
