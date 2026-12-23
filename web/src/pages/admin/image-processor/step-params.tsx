import { useTranslation } from "react-i18next";
import type { ProcessorConfig, ProcessorPreset } from "@/api/admin/image-processor/type.d";
import { FormField } from "@/components/admin-ui/form-field";
import { OptionSelect } from "@/components/admin-ui/option-select";
import { Notice } from "@/components/admin-ui/notice";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  configFields,
  WIDTH_MAX,
  WIDTH_MIN,
  type ProcessorFormErrors,
} from "@/utils/admin/image-processor";

/** 数字输入框的取值：清空时是 NaN，由校验报错；显示时 NaN 还原成空串 */
const numberText = (value: number | undefined) =>
  value === undefined || Number.isNaN(value) ? "" : value;

/**
 * 第三步：参数表单。显示哪些字段由预设与厂商决定（configFields）；
 * 不支持封面的厂商不显示取帧时间并给出提示；校验错误提交过一次后才显示。
 * @param preset 厂商预设
 * @param storageName 绑定的存储名称（摘要）
 * @param name 处理服务名称
 * @param config 参数
 * @param errors 要显示的校验错误
 * @param disabled 整个表单只读
 * @param onNameChange 改名称
 * @param onConfigChange 改参数（局部）
 */
export function StepParams({
  preset,
  storageName,
  name,
  config,
  errors,
  disabled,
  onNameChange,
  onConfigChange,
}: {
  preset: ProcessorPreset;
  storageName: string;
  name: string;
  config: ProcessorConfig;
  errors: ProcessorFormErrors;
  disabled: boolean;
  onNameChange: (name: string) => void;
  onConfigChange: (patch: Partial<ProcessorConfig>) => void;
}) {
  const { t } = useTranslation("admin");
  const fields = configFields(preset);
  const formats = preset.formats.includes(config.format)
    ? preset.formats
    : [config.format, ...preset.formats];

  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-4">
      <dl className="bg-muted/40 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg border px-3 py-2 text-sm">
        <dt className="text-muted-foreground">{t("imageProcessor.vendor")}</dt>
        <dd>{preset.name}</dd>
        <dt className="text-muted-foreground">{t("imageProcessor.boundStorage")}</dt>
        <dd>{storageName}</dd>
      </dl>

      <FormField
        label={t("imageProcessor.name")}
        htmlFor="processor-name"
        error={errors.name}
        required
      >
        <Input
          id="processor-name"
          value={name}
          maxLength={64}
          aria-invalid={!!errors.name}
          onChange={(event) => onNameChange(event.target.value)}
        />
      </FormField>

      <FormField
        label={fields.domainLabel}
        htmlFor="processor-domain"
        error={errors.domain}
        hint={fields.domainHint}
        required
      >
        <Input
          id="processor-domain"
          className="font-mono"
          value={config.domain}
          placeholder={t("imageProcessor.exampleDomain")}
          aria-invalid={!!errors.domain}
          onChange={(event) => onConfigChange({ domain: event.target.value })}
        />
      </FormField>

      <div className="grid grid-cols-2 gap-3">
        <FormField
          label={t("imageProcessor.thumbnailWidth")}
          htmlFor="processor-width"
          error={errors.width}
          hint={t("imageProcessor.widthHint", { min: WIDTH_MIN, max: WIDTH_MAX })}
          required
        >
          <Input
            id="processor-width"
            type="number"
            className="tabular-nums"
            value={numberText(config.width)}
            aria-invalid={!!errors.width}
            onChange={(event) => onConfigChange({ width: event.target.valueAsNumber })}
          />
        </FormField>
        <FormField label={t("imageProcessor.outputFormat")} htmlFor="processor-format">
          <OptionSelect
            id="processor-format"
            value={config.format}
            onValueChange={(format) => onConfigChange({ format })}
            options={formats.map((format) => ({ value: format, label: format }))}
          />
        </FormField>
      </div>

      {fields.quality && (
        <FormField
          label={t("imageProcessor.quality")}
          htmlFor="processor-quality"
          error={errors.quality}
          hint={t("imageProcessor.qualityHint")}
        >
          <Input
            id="processor-quality"
            type="number"
            className="tabular-nums"
            value={numberText(config.quality)}
            aria-invalid={!!errors.quality}
            onChange={(event) => onConfigChange({ quality: event.target.valueAsNumber })}
          />
        </FormField>
      )}

      {fields.time ? (
        <FormField
          label={t("imageProcessor.posterTime")}
          htmlFor="processor-time"
          error={errors.time_sec}
        >
          <Input
            id="processor-time"
            type="number"
            step="0.1"
            min={0}
            className="tabular-nums"
            value={numberText(config.time_sec)}
            aria-invalid={!!errors.time_sec}
            onChange={(event) => onConfigChange({ time_sec: event.target.valueAsNumber })}
          />
        </FormField>
      ) : (
        <Notice tone="danger" title={t("imageProcessor.noPosterSupport")}>
          {t("imageProcessor.posterPlaceholder")}
        </Notice>
      )}

      {fields.mediaEnabled && (
        <SwitchRow
          id="processor-media"
          title={t("imageProcessor.mediaEnabled")}
          hint={t("imageProcessor.mediaHint")}
          checked={config.media_enabled ?? false}
          onChange={(checked) => onConfigChange({ media_enabled: checked })}
        />
      )}

      {fields.onErrorRedirect && (
        <SwitchRow
          id="processor-onerror"
          title={t("imageProcessor.fallbackOriginal")}
          checked={config.on_error_redirect ?? true}
          onChange={(checked) => onConfigChange({ on_error_redirect: checked })}
        />
      )}
    </fieldset>
  );
}

function SwitchRow({
  id,
  title,
  hint,
  checked,
  onChange,
}: {
  id: string;
  title: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
      <label htmlFor={id} className="min-w-0 text-sm">
        <span className="font-medium">{title}</span>
        {hint && <span className="text-muted-foreground mt-0.5 block text-xs">{hint}</span>}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
