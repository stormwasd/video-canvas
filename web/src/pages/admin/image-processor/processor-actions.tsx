import { toast } from "sonner";
import i18n from "i18next";

import {
  deleteImageProcessor,
  disableImageProcessor,
  rollbackImageProcessor,
} from "@/api/admin/image-processor";
import type { ProcessorView } from "@/api/admin/image-processor/type.d";
import { confirm } from "@/components/admin-ui/confirm-dialog";

/**
 * 回滚确认：线上切回上一个已发布版本，当前草稿不受影响。
 * @param target 要回滚的处理服务
 * @param onDone 成功后（刷新列表）
 */
export function confirmRollback(target: ProcessorView, onDone: () => void) {
  return confirm({
    title: i18n.t("admin:imageProcessor.rollbackTitle", { name: target.name }),
    confirmLabel: i18n.t("admin:imageProcessor.rollback"),
    description: (
      <>
        {i18n.t("admin:imageProcessor.rollbackDescription", { version: target.previous_version })}
      </>
    ),
    onConfirm: async () => {
      await rollbackImageProcessor(target.id);
      toast.success(
        i18n.t("admin:imageProcessor.rollbackSuccess", { version: target.previous_version }),
      );
      onDone();
    },
  });
}

/**
 * 停用确认：写明影响——「存储」里的素材回退原图 / 占位。
 * @param target 要停用的处理服务
 * @param onDone 成功后（刷新列表）
 */
export function confirmDisable(target: ProcessorView, onDone: () => void) {
  return confirm({
    title: i18n.t("admin:imageProcessor.disableTitle", { name: target.name }),
    confirmLabel: i18n.t("admin:imageProcessor.disable"),
    destructive: true,
    description: (
      <>{i18n.t("admin:imageProcessor.disableDescription", { storage: target.storage_name })}</>
    ),
    onConfirm: async () => {
      await disableImageProcessor(target.id);
      toast.success(
        i18n.t("admin:imageProcessor.disableSuccess", { storage: target.storage_name }),
      );
      onDone();
    },
  });
}

/**
 * 删除确认：只有草稿 / 已停用的能删，已发布的要先停用（按钮本身已不渲染）。
 * @param target 要删除的处理服务
 * @param onDone 成功后（刷新列表）
 */
export function confirmDelete(target: ProcessorView, onDone: () => void) {
  return confirm({
    title: i18n.t("admin:imageProcessor.deleteTitle", { name: target.name }),
    confirmLabel: i18n.t("admin:imageProcessor.delete"),
    destructive: true,
    description: <>{i18n.t("admin:imageProcessor.deleteDescription")}</>,
    onConfirm: async () => {
      await deleteImageProcessor(target.id);
      toast.success(i18n.t("admin:imageProcessor.deleteSuccess", { name: target.name }));
      onDone();
    },
  });
}
