import { useTranslation } from "react-i18next";
import { ArrowRight, Check, Compass } from "lucide-react";

import { GLASS_PANEL } from "@/components/admin-ui/glass";
import { Button } from "@/components/ui/button";
import { ChromeButton, ChromeTooltip } from "@/components/canvas/chrome/chrome";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useAdminOnboarding } from "@/pages/admin/onboarding/context";

/** 总览的 Agent 配置入口，交接完成后由顶栏按钮承接。 */
export function OnboardingSteps() {
  const { t } = useTranslation("admin");
  const { availability, checking, progress, start, openAssistant, refreshModels } =
    useAdminOnboarding();
  if (availability === "loading") {
    return <Skeleton className="mb-4 h-16 rounded-2xl" aria-label={t("screens.agentCheck")} />;
  }
  const ready = availability === "ready";
  if (ready && progress !== "started") return null;

  const failed = availability === "error";
  const label = failed
    ? t("screens.retry")
    : ready
      ? t("screens.agentOpen")
      : t("screens.agentConfigure");

  return (
    <section
      aria-label={t("screens.agentStart")}
      className={cn(GLASS_PANEL, "mb-4 flex flex-wrap items-center gap-3 rounded-2xl p-4")}
    >
      <h2 className="text-sm font-semibold">{t("screens.agentStart")}</h2>
      <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
        {failed ? (
          <span>{t("screens.agentCheckFailed")}</span>
        ) : (
          <>
            <span className={cn("inline-flex items-center gap-1", ready && "text-status-success")}>
              {ready && <Check className="size-3.5" aria-hidden />}
              {ready ? t("screens.agentReady") : t("screens.agentConfigureModel")}
            </span>
            <ArrowRight aria-hidden className="size-3.5" />
            <span>{t("screens.agentOpen")}</span>
          </>
        )}
      </div>
      <Button
        className="w-full rounded-full sm:ml-auto sm:w-auto"
        data-admin-tour="overview"
        aria-busy={checking}
        onClick={(event) => {
          if (checking) return;
          if (failed) refreshModels(true);
          else if (ready) openAssistant();
          else start(event.currentTarget);
        }}
      >
        {label}
      </Button>
    </section>
  );
}

/** 后台顶栏可随时从当前配置恢复引导。 */
export function OnboardingTrigger() {
  const { t } = useTranslation("admin");
  const { active, availability, checking, start } = useAdminOnboarding();
  const loading = active && (checking || availability === "loading");
  return (
    <ChromeTooltip label={loading ? t("screens.agentCheck") : t("screens.newGuide")} side="bottom">
      <ChromeButton
        aria-label={t("screens.newGuide")}
        aria-busy={loading}
        data-admin-tour="guide"
        size="lg"
        className="bg-chrome ring-chrome-border gap-2 ring-1"
        onClick={(event) => {
          if (!loading) start(event.currentTarget);
        }}
      >
        <Compass className="size-4" />
        <span className="hidden text-xs font-semibold md:inline">{t("screens.newGuide")}</span>
      </ChromeButton>
    </ChromeTooltip>
  );
}
