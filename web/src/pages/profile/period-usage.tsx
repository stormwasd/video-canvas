import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";

import { getMePeriodUsage } from "@/api/me";
import type { ActivityPeriod, ActivityPeriodDto } from "@/api/me/type";
import type { ProjectCreditKind, ProjectCreditUsage } from "@/api/project-credit-usage/type";
import { CreditUsageBody } from "@/components/project-credit-usage";

export function PeriodUsageBreakdown({
  period,
  tz,
  asOf,
  bucket,
  onSummary,
}: {
  period: ActivityPeriod;
  tz: string;
  asOf: string;
  bucket: number | null;
  onSummary: (summary: ActivityPeriodDto) => void;
}) {
  const { t } = useTranslation("profile");
  const [filter, setFilter] = useState<"all" | ProjectCreditKind>("all");
  const [usage, setUsage] = useState<ProjectCreditUsage | null>(null);
  const [result, setResult] = useState<{
    attempt: number;
    asOf: string;
    failed: boolean;
  }>();
  const [attempt, setAttempt] = useState(0);
  const current = result?.attempt === attempt && result.asOf === asOf ? result : undefined;

  useEffect(() => {
    const abort = new AbortController();
    getMePeriodUsage(period, { tz, as_of: asOf }, bucket, abort.signal)
      .then(({ usage, summary }) => {
        if (abort.signal.aborted) return;
        onSummary(summary);
        setUsage(usage);
        setResult({ attempt, asOf, failed: false });
      })
      .catch(() => {
        if (!abort.signal.aborted) setResult({ attempt, asOf, failed: true });
      });
    return () => abort.abort();
  }, [attempt, period, tz, asOf, bucket, onSummary]);

  return (
    <div>
      <div aria-busy={!current}>
        <CreditUsageBody
          usage={usage}
          failed={current?.failed ?? false}
          filter={filter}
          onFilter={setFilter}
          retry={() => setAttempt((value) => value + 1)}
        />
      </div>
      {!current && usage && (
        <p role="status" className="text-muted-foreground border-border border-t px-4 py-2 text-xs">
          {t("refreshingDetails")}
        </p>
      )}
    </div>
  );
}
