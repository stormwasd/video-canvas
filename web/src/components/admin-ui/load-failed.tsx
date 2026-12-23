import type { ComponentProps } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";

/** 列表或抽屉请求失败：「加载失败 · 重试」（全局 toast 已弹，这里只给重试入口） */
function LoadFailed({
  onRetry,
  className,
  ...props
}: Omit<ComponentProps<"div">, "children"> & { onRetry: () => void }) {
  const { t } = useTranslation("admin");
  return (
    <div
      data-slot="load-failed"
      role="alert"
      className={cn(
        "text-muted-foreground flex items-center justify-center gap-2 py-12 text-sm",
        className,
      )}
      {...props}
    >
      {t("shared.loadFailed")}
      <Button variant="link" size="xs" className="px-0" onClick={onRetry}>
        {t("shared.retry")}
      </Button>
    </div>
  );
}

export { LoadFailed };
