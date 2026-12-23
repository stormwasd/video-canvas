import { ShieldAlert } from "lucide-react";
import { Link } from "react-router";

import { Notice } from "@/components/admin-ui/notice";
import { Button } from "@/components/ui/button";
import { useTranslation } from "react-i18next";

/**
 * 没有管理权限时的整页提示。角色变更后端最多延迟一个缓存周期，所以给“重试”。
 * @param onRetry 点重试时重新取角色；不传则不显示按钮
 */
export function ForbiddenView({ onRetry }: { onRetry?: () => void }) {
  const { t } = useTranslation("admin");
  return (
    <main className="grid min-h-svh place-items-center p-6">
      <div className="flex max-w-sm flex-col items-center gap-3 text-center">
        <ShieldAlert className="text-destructive size-10" />
        <h1 className="text-xl font-semibold">{t("shared.forbiddenTitle")}</h1>
        <p className="text-muted-foreground text-sm">{t("shared.forbiddenDescription")}</p>
        <div className="flex items-center gap-3">
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              {t("shared.retry")}
            </Button>
          )}
          <Link to="/" className="text-primary text-sm hover:underline">
            {t("shared.backToCanvas")}
          </Link>
        </div>
      </div>
    </main>
  );
}

/** 只读提示：admin 看插件页 / 渠道页时显示，说明为什么没有写操作按钮 */
export function ReadOnlyNotice({ what, className }: { what: string; className?: string }) {
  const { t } = useTranslation("admin");
  return (
    <Notice tone="info" title={t("shared.readOnly")} className={className}>
      {what}
      {t("shared.superAdminRequired")}
    </Notice>
  );
}
