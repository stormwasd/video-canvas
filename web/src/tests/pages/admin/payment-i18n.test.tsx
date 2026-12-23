import { afterAll, beforeAll, expect, test } from "bun:test";
import i18n from "i18next";
import { I18nextProvider } from "react-i18next";

import type { PaymentProduct } from "@/api/admin/payment/type.d";
import { installDom, type DomEnv } from "@/tests/helpers/dom";

let dom: DomEnv;
let ProductTable: typeof import("@/pages/admin/payment/product-table").ProductTable;

beforeAll(async () => {
  dom = await installDom();
  ProductTable = (await import("@/pages/admin/payment/product-table")).ProductTable;
});

afterAll(() => dom?.restore());

test("商品表格随语言切换更新列名与操作，保留商品原文", async () => {
  const locale = i18n.cloneInstance({ lng: "zh-CN" });
  await locale.changeLanguage("zh-CN");
  const product: PaymentProduct = {
    id: 1,
    name: "活动商品",
    price_fen: 10000,
    base_credits: 100,
    bonus_credits: 10,
    badge: "",
    sort: 1,
    on_sale: true,
    sold_count: 0,
    version: 1,
    created_at: "",
    updated_at: "",
  };
  const page = await dom.mount(
    <I18nextProvider i18n={locale}>
      <ProductTable
        products={[product]}
        status="ready"
        busy={false}
        togglingId={null}
        onRetry={() => {}}
        actions={{
          onEdit: () => {},
          onDelete: () => {},
          onToggleSale: () => {},
          onMove: () => {},
          onCreate: () => {},
        }}
      />
    </I18nextProvider>,
  );

  try {
    expect(page.container.textContent).toContain("基础积分");
    await dom.act(() => locale.changeLanguage("en-US").then(() => undefined));
    expect(page.container.textContent).toContain("Base credits");
    expect(page.container.textContent).toContain(product.name);
    expect(page.container.querySelector('[aria-label="Unpublish 活动商品"]')).not.toBeNull();
  } finally {
    await page.unmount();
  }
});
