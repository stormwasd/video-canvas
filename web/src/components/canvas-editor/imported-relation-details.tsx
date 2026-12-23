import { Link2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { ChromeButton } from "@/components/canvas/chrome/chrome";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ImportedRelation, ImportedRelationEndpoint } from "@/types";

function endpointLabel(endpoint: ImportedRelationEndpoint | undefined, unknown: string) {
  const label = endpoint?.label || endpoint?.originalId || endpoint?.nodeId || unknown;
  return endpoint?.handle ? `${label}（${endpoint.handle}）` : label;
}

function relationLabel(relation: ImportedRelation | string, unknown: string) {
  if (typeof relation === "string") return relation;
  return (
    relation.detail ||
    `${endpointLabel(relation.source, unknown)} → ${endpointLabel(relation.target, unknown)}`
  );
}

export function ImportedRelationDetails({ relations }: { relations: readonly ImportedRelation[] }) {
  const { t } = useTranslation("canvas");
  const reasonLabel = {
    outside_scope: t("importedRelations.outsideScope"),
    incompatible_or_cycle: t("importedRelations.incompatible"),
    prompt_outside_scope: t("importedRelations.promptOutsideScope"),
    reference_outside_scope: t("importedRelations.referenceOutsideScope"),
    legacy: t("importedRelations.legacy"),
  };
  const copy = () =>
    void navigator.clipboard.writeText(JSON.stringify(relations, null, 2)).then(
      () => toast.success(t("importedRelations.copied")),
      () => toast.error(t("importedRelations.copyFailed")),
    );

  return (
    <Popover>
      <PopoverTrigger
        render={
          <ChromeButton
            aria-label={t("importedRelations.title")}
            title={t("importedRelations.title")}
          />
        }
      >
        <Link2 />
        <span className="hidden sm:inline">{t("importedRelations.title")}</span>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        className="nodrag nowheel w-80 max-w-[calc(100vw-2rem)]"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium">
            {t("importedRelations.summary", { count: relations.length })}
          </p>
          <Button size="sm" variant="ghost" onClick={copy}>
            {t("importedRelations.copy")}
          </Button>
        </div>
        <ul className="max-h-64 space-y-2 overflow-auto text-sm">
          {relations.map((relation, index) => (
            <li key={index} className="break-words">
              <p>{relationLabel(relation, t("importedRelations.unknownNode"))}</p>
              <p className="text-muted-foreground text-xs">
                {reasonLabel[relation.reason as keyof typeof reasonLabel] ?? reasonLabel.legacy}
                {relation.field && ` · ${relation.field}`}
              </p>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
