import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import {
  CircleCheckBig,
  CircleSlash,
  ExternalLink,
  Loader2,
  OctagonAlert,
  RefreshCw,
  Timer,
} from "lucide-react";

import type { MethodDto, OrderDto, PayMethod, ProductDto } from "@/api/payment/type";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { METHOD_LABEL } from "@/store/payment";
import { formatCredits, formatYuan } from "@/utils/payment/format";
import { formatCountdown, remainingSeconds } from "@/utils/payment/flow";

import { CheckoutQr } from "./checkout-qr";

/** 支付方式图标底色：品牌色，两个支付方式一眼能分开 */
const METHOD_BADGE: Record<PayMethod, { text: string; className: string }> = {
  wechat: { text: "wechatBadge", className: "bg-[#07c160]" },
  alipay: { text: "alipayBadge", className: "bg-[#1677ff]" },
};

/** 用到「当前时间」的组件：每秒走一次，只更新自己，不让整个弹窗重绘 */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

interface ConfirmPanelProps {
  /** 选中的商品；没有商品时为 undefined */
  product: ProductDto | undefined;
  /** 两种支付方式及可用状态 */
  methods: MethodDto[];
  /** 选中的支付方式 */
  method: PayMethod | null;
  /** 下单失败的提示 */
  errorMessage: string;
  /** 正在下单 */
  submitting: boolean;
  /** 选支付方式 */
  onSelectMethod: (m: PayMethod) => void;
  /** 立即支付 */
  onSubmit: () => void;
}

/** 确认面板：当前选择、实付金额、支付方式、立即支付 */
export function ConfirmPanel({
  product,
  methods,
  method,
  errorMessage,
  submitting,
  onSelectMethod,
  onSubmit,
}: ConfirmPanelProps) {
  const { t } = useTranslation("payment");
  const anyAvailable = methods.some((m) => m.available);
  const total = product ? product.baseCredits + product.bonusCredits : 0;
  return (
    <div className="bg-card flex flex-col gap-3 rounded-xl border p-4">
      <div className="text-muted-foreground text-xs">{t("current")}</div>
      {product ? (
        <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">{t("baseCredits")}</dt>
          <dd className="font-mono tabular-nums">{formatCredits(product.baseCredits)}</dd>
          <dt className="text-muted-foreground">{t("bonusCredits")}</dt>
          <dd className="font-mono tabular-nums">
            {product.bonusCredits ? `+${formatCredits(product.bonusCredits)}` : "—"}
          </dd>
          <dt className="text-muted-foreground">{t("totalCredits")}</dt>
          <dd className="font-mono font-semibold tabular-nums">{formatCredits(total)}</dd>
        </dl>
      ) : (
        <p className="text-muted-foreground text-sm">{t("choose")}</p>
      )}
      <div className="flex items-baseline justify-between border-t pt-3">
        <span className="text-muted-foreground text-sm">{t("amount")}</span>
        <b className="text-2xl tabular-nums">{product ? formatYuan(product.priceFen) : "—"}</b>
      </div>
      <div className="grid gap-1.5" role="group" aria-label={t("method")}>
        {methods.map((m) => {
          const badge = METHOD_BADGE[m.method];
          const selected = method === m.method && m.available;
          return (
            <button
              key={m.method}
              type="button"
              disabled={!m.available || submitting}
              aria-pressed={selected}
              onClick={() => onSelectMethod(m.method)}
              className={cn(
                "flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left text-sm outline-none transition-colors",
                "focus-visible:ring-ring/50 focus-visible:ring-2",
                selected ? "border-foreground ring-foreground ring-1" : "hover:bg-accent/50",
                !m.available && "cursor-not-allowed opacity-55",
              )}
            >
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-md text-xs font-bold text-white",
                  badge.className,
                )}
              >
                {t(badge.text)}
              </span>
              <span>{METHOD_LABEL[m.method]}</span>
              {!m.available && m.reason ? (
                <span className="text-muted-foreground ml-auto text-xs">{m.reason}</span>
              ) : null}
            </button>
          );
        })}
      </div>
      {errorMessage ? (
        <div
          className="text-destructive bg-destructive/10 flex gap-2 rounded-lg px-3 py-2 text-xs"
          role="alert"
        >
          <OctagonAlert className="mt-px size-3.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : null}
      <Button
        size="lg"
        className="h-10"
        disabled={!product || !anyAvailable || submitting}
        onClick={onSubmit}
      >
        {submitting ? <Loader2 className="animate-spin" /> : null}
        {submitting ? t("submitting") : anyAvailable ? t("pay") : t("disabled")}
      </Button>
      <p className="text-muted-foreground text-center text-[11px]">
        {anyAvailable ? t("terms") : t("methodsUnavailable")}
      </p>
    </div>
  );
}

interface CheckoutPanelProps {
  /** 当前订单（pending） */
  order: OrderDto;
  /** 我已完成支付：主动查单 */
  onCheck: () => void;
  /** 取消订单 */
  onCancel: () => void;
  /** 重新下单（订单已过期时） */
  onReorder: () => void;
  /** 正在取消，禁用按钮 */
  busy: boolean;
}

/** 收银面板：二维码或跳转按钮、倒计时、我已完成支付、取消 */
export function CheckoutPanel({ order, onCheck, onCancel, onReorder, busy }: CheckoutPanelProps) {
  const { t } = useTranslation("payment");
  const now = useNow(true);
  const left = remainingSeconds(order.expiresAt, now);
  const expired = left === 0;
  const checkout = order.checkout;
  const method = METHOD_BADGE[order.method];
  const isQr = checkout?.mode === "qrcode" || checkout?.mode === "qrcode_image";
  return (
    <div className="bg-card flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex items-center gap-2">
        <span
          className={cn(
            "grid size-6 place-items-center rounded-md text-xs font-bold text-white",
            method.className,
          )}
        >
          {t(method.text)}
        </span>
        <b className="text-sm">{METHOD_LABEL[order.method]}</b>
        <b className="ml-auto text-lg tabular-nums">{formatYuan(order.amountFen)}</b>
      </div>
      {checkout && isQr ? (
        <>
          <CheckoutQr
            mode={checkout.mode as "qrcode" | "qrcode_image"}
            value={checkout.value}
            expired={expired}
          />
          <p className="text-muted-foreground text-center text-xs">
            {t("scan", { method: t(order.method), amount: formatYuan(order.amountFen) })}
          </p>
        </>
      ) : checkout ? (
        <div className="grid place-items-center gap-2 rounded-lg border px-3 py-4 text-center">
          <ExternalLink className="size-5" />
          <span className="text-sm">{t("newTab")}</span>
          <Button
            className="w-full"
            disabled={expired}
            onClick={() => window.open(checkout.value, "_blank", "noopener,noreferrer")}
          >
            {t("gotoPay", { method: METHOD_LABEL[order.method] })}
          </Button>
          <span className="text-muted-foreground text-[11px]">{t("returnAfter")}</span>
        </div>
      ) : null}
      <div className="text-muted-foreground flex items-center justify-center gap-1.5 text-xs">
        <Timer className="size-3.5" />
        <span className="font-mono tabular-nums">
          {expired ? t("expired") : t("remaining", { time: formatCountdown(left) })}
        </span>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted-foreground">{t("creditedCredits")}</dt>
        <dd className="text-right font-mono tabular-nums">{formatCredits(order.credits)}</dd>
        <dt className="text-muted-foreground">{t("orderNo")}</dt>
        <dd className="text-right font-mono text-[11px] break-all">{order.orderNo}</dd>
      </dl>
      {expired ? (
        <Button onClick={onReorder} disabled={busy}>
          {t("reorder")}
        </Button>
      ) : (
        <>
          <Button onClick={onCheck} disabled={busy}>
            <RefreshCw /> {t("paid")}
          </Button>
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            {t("cancelOrder")}
          </Button>
        </>
      )}
      <p className="text-muted-foreground text-[11px]">{t("closeHint")}</p>
    </div>
  );
}

/** 到账成功面板 */
export function SuccessPanel({ order, onContinue }: { order: OrderDto; onContinue: () => void }) {
  const { t } = useTranslation("payment");
  return (
    <div className="bg-card flex flex-col items-center gap-2 rounded-xl border px-4 py-7 text-center">
      <CircleCheckBig className="text-status-success size-9" />
      <b className="text-lg">{t("added", { count: formatCredits(order.credits) })}</b>
      <p className="text-muted-foreground text-xs">
        {order.latePaid ? t("latePayment") : t("success")}
      </p>
      <span className="text-muted-foreground font-mono text-[11px]">
        {t("orderNumber", { number: order.orderNo })}
      </span>
      <Button className="mt-1" onClick={onContinue}>
        {t("continue")}
      </Button>
    </div>
  );
}

/** 订单已关闭面板（过期、取消、在别处被关闭） */
export function ClosedPanel({ order, onBack }: { order: OrderDto; onBack: () => void }) {
  const { t } = useTranslation("payment");
  const reason =
    order.closeReason === "timeout"
      ? t("timeout")
      : order.closeReason === "admin"
        ? t("adminClosed")
        : t("closedReason");
  return (
    <div className="bg-card flex flex-col items-center gap-2 rounded-xl border px-4 py-7 text-center">
      <CircleSlash className="text-muted-foreground size-8" />
      <b>{t("closed")}</b>
      <p className="text-muted-foreground text-xs">
        {reason}
        {t("paidLater")}
      </p>
      <Button variant="outline" onClick={onBack}>
        {t("chooseAgain")}
      </Button>
    </div>
  );
}

/** 异常面板：金额等核对不通过，不自动入账，等管理员处理 */
export function AbnormalPanel({ order, onBack }: { order: OrderDto; onBack: () => void }) {
  const { t } = useTranslation("payment");
  return (
    <div className="bg-card flex flex-col items-center gap-2 rounded-xl border px-4 py-7 text-center">
      <OctagonAlert className="text-destructive size-8" />
      <b>{t("abnormal")}</b>
      <p className="text-muted-foreground text-xs">{t("contactAdmin")}</p>
      <span className="font-mono text-[11px]">{t("orderNumber", { number: order.orderNo })}</span>
      <Button variant="outline" onClick={onBack}>
        {t("back")}
      </Button>
    </div>
  );
}

/** 面板加载中 */
export function PanelLoading() {
  return (
    <div className="bg-card grid min-h-60 place-items-center rounded-xl border">
      <Loader2 className="text-muted-foreground size-6 animate-spin" />
    </div>
  );
}
