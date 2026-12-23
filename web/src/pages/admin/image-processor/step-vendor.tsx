import { useTranslation } from "react-i18next";
import { Cloud } from "lucide-react";

import type { ProcessorPreset, ProcessorVendor } from "@/api/admin/image-processor/type.d";
import { ChoiceCard, ChoiceCardGroup } from "@/components/admin-ui/choice-card";
import { Tag } from "@/components/admin-ui/tag";
import { isOwnStorageVendor, storageProviderLabel } from "@/utils/admin/image-processor";

/**
 * 第一步：选厂商。“必须使用自家存储”和“无视频封面”在这里就亮出来，不等用户选到一半才发现不行；
 * 名称、能力都按预设渲染。
 * @param presets 厂商预设
 * @param value 当前选中的厂商
 * @param disabled 整组禁用（只读，或已创建的处理服务不能换厂商）
 * @param onChange 选择厂商
 */
export function StepVendor({
  presets,
  value,
  disabled,
  onChange,
}: {
  presets: ProcessorPreset[];
  value: ProcessorVendor | null;
  disabled: boolean;
  onChange: (vendor: ProcessorVendor) => void;
}) {
  const { t } = useTranslation("admin");
  return (
    <div className="flex flex-col gap-3">
      <ChoiceCardGroup aria-label={t("imageProcessor.serviceVendor")}>
        {presets.map((preset) => (
          <ChoiceCard
            key={preset.vendor}
            indicator
            selected={preset.vendor === value}
            disabled={disabled}
            className="data-selected:disabled:opacity-100"
            onClick={() => onChange(preset.vendor)}
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                <Cloud className="size-4 shrink-0" />
                {preset.name}
                {isOwnStorageVendor(preset.vendor) && (
                  <Tag tone="warning">{t("imageProcessor.ownStorage")}</Tag>
                )}
                {!preset.supports_poster && (
                  <Tag tone="danger">{t("imageProcessor.withoutPoster")}</Tag>
                )}
              </span>
              <span className="text-muted-foreground text-xs">
                {t("imageProcessor.storageLabel", {
                  provider: storageProviderLabel(preset.storage_provider),
                })}
                {preset.requires_public_base && t("imageProcessor.requiresPublicDomain")}
              </span>
            </span>
          </ChoiceCard>
        ))}
      </ChoiceCardGroup>
    </div>
  );
}
