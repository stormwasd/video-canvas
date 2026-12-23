import { useMemo } from "react";
import NumberFlow from "@number-flow/react";
import i18n from "i18next";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import {
  Keyboard,
  LogOut,
  MoreHorizontal,
  Settings,
  ShieldCheck,
  Sparkle,
  User,
} from "lucide-react";

import {
  ChromeButton,
  ChromePill,
  ChromeSeparator,
  ChromeTooltip,
} from "@/components/canvas/chrome/chrome";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LanguageSubmenu } from "@/components/language-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ProjectCreditUsagePill } from "@/components/project-credit-usage";
import { UserAvatar } from "@/components/user-avatar";
import { cn } from "@/lib/utils";
import { openPaymentStore } from "@/components/payment/payment-dialog";
import { useCreditsStore } from "@/store/credits";
import { useHasPendingOrder, usePaymentEnabled } from "@/store/payment";
import { useMeStore } from "@/store/me";
import { useWsStore, type ConnectionState } from "@/store/ws";
import { canEnterAdmin } from "@/utils/admin/role";
import { displayName } from "@/utils/profile/profile-rules";
import { logout } from "@/utils/storage/session";
import { getRole, getToken } from "@/utils/storage/token";
import { getCurrentUserId } from "@/utils/storage/user-id";

/** 实时进度连接状态的说明，key 在 common:ws 下 */
const wsText = (connection: ConnectionState) => i18n.t(`common:ws.${connection}`);

/**
 * 从登录令牌里读出用户名，读不出就返回 null（令牌是不透明串时）。
 * 只在 /me 资料还没拉到时兜底，正常显示用 me.nickname || me.username
 */
export function useUsername() {
  return useMemo(() => {
    try {
      const payload = getToken()?.split(".")[1];
      if (!payload) return null;
      const json = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
      const name = json.username ?? json.name ?? json.sub;
      return typeof name === "string" && name ? name : null;
    } catch {
      return null;
    }
  }, []);
}

/** 当前账号能否进入管理后台：读登录时存下的角色，普通用户不显示入口 */
export function useCanEnterAdmin() {
  return useMemo(() => canEnterAdmin(getRole()), []);
}

/** 积分按钮里的内容：实时连接状态点 + 积分图标 + 可用积分；有待支付订单时右上角挂一个小圆点 */
function CreditsFace({ showPendingDot, personal }: { showPendingDot: boolean; personal: boolean }) {
  const credits = useCreditsStore((state) => state.credits);
  const connection = useWsStore((state) => state.connection);
  const down = connection === "reconnecting" || connection === "closed";
  const pending = connection === "connecting" || connection === "idle";
  return (
    <>
      {!personal && (
        <span
          title={wsText(connection)}
          className={cn(
            "size-1.5 rounded-full",
            down
              ? "bg-status-warning ring-status-warning/20 animate-pulse ring-3"
              : pending
                ? "bg-muted-foreground/50"
                : "bg-status-success ring-status-success/15 ring-3",
          )}
        />
      )}
      <Sparkle className="fill-credit text-credit size-4.5!" strokeWidth={0} />
      {credits ? (
        <NumberFlow
          value={credits.available}
          className={cn("tabular-nums", personal && "max-sm:hidden")}
        />
      ) : (
        <span className={cn("text-muted-foreground", personal && "max-sm:hidden")}>—</span>
      )}
      {showPendingDot ? (
        <span
          title={i18n.t("common:credits.pendingOrder")}
          className="bg-status-warning border-background absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2"
        />
      ) : null}
    </>
  );
}

/** 积分按钮的公共样式 */
const CREDITS_BUTTON_CLASS =
  "text-foreground relative h-9 gap-2 pr-3 pl-2.5 font-mono text-sm font-semibold";

/**
 * 积分菜单（不带胶囊）：放进任意 ChromePill 里用。
 * 支付功能开启时，点它直接打开积分商城（余额、冻结信息在商城顶部）；没开启时保持原来的余额小卡片。
 */
export function CreditsMenu({ personal = false }: { personal?: boolean }) {
  const payEnabled = usePaymentEnabled();
  const hasPending = useHasPendingOrder();
  const credits = useCreditsStore((state) => state.credits);
  const refresh = useCreditsStore((state) => state.refresh);
  const connection = useWsStore((state) => state.connection);
  const down = connection === "reconnecting" || connection === "closed";
  const { t } = useTranslation();
  const label = personal ? t("credits.mine") : t("credits.label");
  /** 读屏文案：画布内的积分按钮还要带上实时进度的连接状态 */
  const withConnection = (text: string) =>
    personal ? text : t("credits.withConnection", { text, connection: wsText(connection) });
  const buttonClass = cn(CREDITS_BUTTON_CLASS, personal && "max-sm:gap-1 max-sm:px-2");

  if (payEnabled) {
    return (
      <ChromeButton
        aria-label={withConnection(t("credits.openStore", { label }))}
        className={buttonClass}
        onClick={() => openPaymentStore()}
      >
        <CreditsFace showPendingDot={hasPending} personal={personal} />
      </ChromeButton>
    );
  }

  return (
    <Popover onOpenChange={(open) => open && void refresh()}>
      <PopoverTrigger
        render={
          <ChromeButton aria-label={withConnection(label)} className={buttonClass}>
            <CreditsFace showPendingDot={false} personal={personal} />
          </ChromeButton>
        }
      />
      <PopoverContent align="end" sideOffset={10} className="w-64 gap-0 rounded-xl p-0">
        <div className="flex items-baseline gap-2 px-4 pt-4 pb-3">
          <span className="font-mono text-2xl font-semibold tabular-nums">
            {credits ? <NumberFlow value={credits.available} /> : "—"}
          </span>
          <span className="text-muted-foreground text-xs">{t("credits.available")}</span>
        </div>
        <dl className="border-border grid grid-cols-[1fr_auto] gap-y-2 border-t px-4 py-3 text-xs">
          <dt className="text-muted-foreground">{t("credits.balance")}</dt>
          <dd className="font-mono tabular-nums">{credits?.balance ?? "—"}</dd>
          <dt className="text-muted-foreground">{t("credits.frozen")}</dt>
          <dd className="font-mono tabular-nums">{credits?.frozen ?? "—"}</dd>
        </dl>
        {!personal && (
          <p
            className={cn(
              "border-border flex items-center gap-2 border-t px-4 py-2.5 text-xs",
              down ? "text-status-warning" : "text-muted-foreground",
            )}
          >
            {wsText(connection)}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** 积分胶囊：只有积分一个按钮，首页顶栏用；画布右上角把积分和头像合在一个胶囊里 */
export function CreditsPill() {
  return (
    <ChromePill>
      <CreditsMenu />
    </ChromePill>
  );
}

/** 右上角：更多菜单、积分、账户 */
export function CanvasAccountToolbar({
  onOpenSettings,
  onOpenShortcuts,
  showCredits,
  usageCanvasId,
  usageRoom,
  usageCollaborationRole,
}: {
  onOpenSettings: () => void;
  onOpenShortcuts?: () => void;
  showCredits: boolean;
  usageCanvasId?: string;
  usageRoom?: string;
  usageCollaborationRole?: "owner" | "editor";
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const tokenUsername = useUsername();
  const me = useMeStore((state) => state.me);
  const username = displayName(me) || tokenUsername;
  const showAdmin = useCanEnterAdmin();

  return (
    <div data-canvas-account-toolbar className="contents">
      <ChromePill>
        <DropdownMenu modal={false}>
          <ChromeTooltip label={t("actions.more")} side="bottom">
            <DropdownMenuTrigger render={<ChromeButton aria-label={t("actions.more")} />}>
              <MoreHorizontal />
            </DropdownMenuTrigger>
          </ChromeTooltip>
          <DropdownMenuContent align="end" sideOffset={10} className="w-56">
            <DropdownMenuItem onClick={onOpenSettings}>
              <Settings />
              {t("account.canvasSettings")}
            </DropdownMenuItem>
            {onOpenShortcuts && (
              <DropdownMenuItem onClick={onOpenShortcuts}>
                <Keyboard />
                {t("account.shortcuts")}
                <DropdownMenuShortcut>?</DropdownMenuShortcut>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </ChromePill>

      {usageCanvasId && (
        <ProjectCreditUsagePill
          scope="canvas"
          projectId={usageCanvasId}
          room={usageRoom}
          collaborationRole={usageCollaborationRole}
          accountId={getCurrentUserId() ?? undefined}
        />
      )}
      {/* 积分和头像合在一个胶囊里，头像 32px，比原来的 40px 小一圈，不抢积分的视线（设计稿 6.15） */}
      <ChromePill>
        {showCredits && (
          <>
            <CreditsMenu personal />
            <ChromeSeparator />
          </>
        )}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            render={<ChromeButton aria-label={t("account.menu")} className="size-9 min-w-9 px-0" />}
          >
            {me ? (
              <UserAvatar userId={me.id} name={username ?? ""} src={me.avatarUrl} size={32} />
            ) : (
              <span className="bg-muted-foreground grid size-8 place-items-center rounded-full text-sm font-semibold text-white uppercase">
                {username?.slice(0, 1) ?? t("account.fallbackInitial")}
              </span>
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={10} className="w-52">
            {username && (
              <DropdownMenuGroup>
                <DropdownMenuLabel className="truncate">{username}</DropdownMenuLabel>
              </DropdownMenuGroup>
            )}
            <DropdownMenuItem onClick={() => navigate("/profile")}>
              <User />
              {t("account.profile")}
            </DropdownMenuItem>
            {showAdmin && (
              <DropdownMenuItem onClick={() => navigate("/admin/ai")}>
                <ShieldCheck />
                {t("account.adminConsole")}
              </DropdownMenuItem>
            )}
            <LanguageSubmenu />
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={logout}>
              <LogOut />
              {t("account.logout")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </ChromePill>
    </div>
  );
}
