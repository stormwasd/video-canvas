import { useTranslation } from "react-i18next";
import { Info } from "lucide-react";

import { ChoiceCard, ChoiceCardGroup } from "@/components/admin-ui/choice-card";
import {
  CopyBlock,
  CopyBlockCode,
  CopyBlockHeader,
  CopyBlockTitle,
} from "@/components/admin-ui/copy-block";
import { CopyButton } from "@/components/admin-ui/copy-button";
import { FormField } from "@/components/admin-ui/form-field";
import { OptionSelect } from "@/components/admin-ui/option-select";
import { Tag } from "@/components/admin-ui/tag";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { corsRules } from "@/utils/admin/storage-endpoint";
import { ttlOptions } from "@/utils/admin/storage-rules";

import { DIRECT_METHOD_LABEL } from "./provider-meta";
import type { SectionProps } from "./section-props";

/**
 * 访问方式：私有桶走签名地址（选有效期），公开读 / CDN 填公开域名。
 * 画布里存的是稳定地址 /files/<key>，签名有效期只影响单次访问，不会让画布里的素材失效。
 */
export function AccessFields({ form, patch, errors, readOnly }: SectionProps) {
  const { t } = useTranslation("admin");
  return (
    <div className="flex flex-col gap-3">
      <ChoiceCardGroup aria-label={t("storage.access")} className="grid-cols-2">
        <ChoiceCard
          selected={form.access === "private"}
          disabled={readOnly}
          className="flex-col gap-0.5 p-2.5 data-selected:disabled:opacity-100"
          onClick={() => patch({ access: "private" })}
        >
          <span className="text-sm font-medium">{t("storage.privateSigned")}</span>
          <span className="text-muted-foreground text-xs">{t("storage.recommended")}</span>
        </ChoiceCard>
        <ChoiceCard
          selected={form.access === "public"}
          disabled={readOnly}
          className="flex-col gap-0.5 p-2.5 data-selected:disabled:opacity-100"
          onClick={() => patch({ access: "public" })}
        >
          <span className="text-sm font-medium">{t("storage.publicCdn")}</span>
          <span className="text-muted-foreground text-xs">{t("storage.fixedUrl")}</span>
        </ChoiceCard>
      </ChoiceCardGroup>

      {form.access === "private" ? (
        <FormField label={t("storage.signedTtl")} htmlFor="storage-ttl" error={errors.signedTtlSec}>
          <OptionSelect
            id="storage-ttl"
            value={String(form.signedTtlSec)}
            disabled={readOnly}
            invalid={!!errors.signedTtlSec}
            onValueChange={(value) => patch({ signedTtlSec: Number(value) })}
            options={ttlOptions(form.signedTtlSec).map((item) => ({
              value: String(item.value),
              label: item.label,
            }))}
          />
        </FormField>
      ) : (
        <FormField
          label={t("storage.publicDomain")}
          htmlFor="storage-public-url"
          error={errors.publicBaseUrl}
          required
        >
          <Input
            id="storage-public-url"
            className="font-mono"
            value={form.publicBaseUrl}
            placeholder={
              form.provider === "r2" ? t("storage.domainExample") : "https://cdn.example.com"
            }
            disabled={readOnly}
            aria-invalid={!!errors.publicBaseUrl}
            onChange={(event) => patch({ publicBaseUrl: event.target.value })}
          />
        </FormField>
      )}
    </div>
  );
}

/**
 * 允许浏览器直传：开启后文件直接传到桶里，不经过后端，失败时自动回退到后端中转。
 * 直传方式跟着服务商预设走，管理员不用选；桶上需要配置 CORS，这里给出规则并一键复制。
 * MVP 不在这里真实探测浏览器直传（需要在浏览器里真正传一次），以桶上配好 CORS 为前提。
 */
export function DirectUploadFields({ form, patch, readOnly, preset }: SectionProps) {
  const { t } = useTranslation("admin");
  const method = preset?.direct_method;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const rules = method ? corsRules(method, origin) : "";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Label htmlFor="storage-direct" className="text-sm font-semibold">
            {t("storage.allowDirectUpload")}
          </Label>
        </div>
        <Switch
          id="storage-direct"
          checked={form.directUpload}
          disabled={readOnly}
          onCheckedChange={(checked) => patch({ directUpload: checked })}
        />
      </div>
      {form.directUpload && method && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground">{t("storage.directMethod")}</span>
            <Tag tone={method === "presigned_put" ? "warning" : "neutral"}>
              {DIRECT_METHOD_LABEL[method]}
            </Tag>
          </div>
          <CopyBlock>
            <CopyBlockHeader>
              <CopyBlockTitle>
                <Info />
                {t("storage.corsRequired")}
              </CopyBlockTitle>
              <CopyButton text={rules} label={t("storage.copyRules")} />
            </CopyBlockHeader>
            <CopyBlockCode>{rules}</CopyBlockCode>
          </CopyBlock>
        </>
      )}
    </div>
  );
}
