import i18n from "i18next";
import {
  Cloud,
  CloudCog,
  CloudLightning,
  Database,
  HardDrive,
  type LucideIcon,
} from "lucide-react";

import type { StorageProvider } from "@/api/admin/storage/type.d";

/** 页面里每个服务商的展示信息：图标与填写提示。服务商名称、地域、直传方式不在这里，一律来自预设接口 */
export type ProviderMeta = {
  /** 图标 */
  icon: LucideIcon;
  /** 服务商卡片里的一句话说明 */
  hint: string;
  /** 桶名输入框下的提示 */
  /** 桶名输入框的占位 */
  bucketPlaceholder: string;
  /** AccessKey ID 在该服务商控制台里的叫法 */
  keyLabel: string;
  /** Secret 在该服务商控制台里的叫法 */
  secretLabel: string;
  /** 凭证区的权限建议 */
  /** 选公开访问时的额外提示；没有则为空串 */
};

/** 各服务商的展示信息 */
export const PROVIDER_META: Record<StorageProvider, ProviderMeta> = {
  local: {
    icon: HardDrive,
    get hint() {
      return i18n.t("admin:storage.builtinConfig");
    },
    bucketPlaceholder: "",
    keyLabel: "",
    secretLabel: "",
  },
  aliyun_oss: {
    icon: Cloud,
    get hint() {
      return i18n.t("admin:storage.s3Compatible");
    },
    bucketPlaceholder: "video-canvas-prod",
    keyLabel: "AccessKey ID",
    secretLabel: "AccessKey Secret",
  },
  tencent_cos: {
    icon: CloudCog,
    get hint() {
      return i18n.t("admin:storage.s3Compatible");
    },
    bucketPlaceholder: "canvas-1250000000",
    keyLabel: "SecretId",
    secretLabel: "SecretKey",
  },
  s3: {
    icon: Database,
    get hint() {
      return i18n.t("admin:storage.includesMinio");
    },
    bucketPlaceholder: "video-canvas-prod",
    keyLabel: "AccessKey ID",
    secretLabel: "AccessKey Secret",
  },
  r2: {
    icon: CloudLightning,
    get hint() {
      return i18n.t("admin:storage.r2Hint");
    },
    bucketPlaceholder: "video-canvas-prod",
    get keyLabel() {
      return i18n.t("admin:storage.r2Key");
    },
    secretLabel: "Secret Access Key",
  },
};

/** 寻址方式的下拉文案 */
export const ADDRESSING_OPTIONS = [
  {
    value: "auto",
    get label() {
      return i18n.t("admin:storage.automatic");
    },
  },
  {
    value: "virtual",
    get label() {
      return i18n.t("admin:storage.virtualHost");
    },
  },
  {
    value: "path",
    get label() {
      return i18n.t("admin:storage.pathStyle");
    },
  },
] as const;

/** 直传方式的说明文案，跟着服务商预设走，管理员不用选 */
export const DIRECT_METHOD_LABEL = {
  get post_policy() {
    return i18n.t("admin:storage.postPolicy");
  },
  get presigned_put() {
    return i18n.t("admin:storage.presignedPut");
  },
} as const;
