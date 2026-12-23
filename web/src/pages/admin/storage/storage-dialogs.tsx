import i18n from "i18next";
import { toast } from "sonner";

import { deleteStorage, getStorageDeleteCheck, setDefaultStorage } from "@/api/admin/storage";
import type { StorageView } from "@/api/admin/storage/type.d";
import { confirm } from "@/components/admin-ui/confirm-dialog";
import { formatCount } from "@/utils/admin/storage-rules";

/**
 * 设为默认的确认框：写明影响范围——新文件写进新默认，已有素材不移动，进行中的生成任务产物写入新默认。
 * @param target 要设为默认的存储
 * @param current 当前的默认存储（用来写“已有 N 个素材不会移动”）；找不到时为空
 * @param onDone 切换成功后（刷新列表）；失败也会调用一次，因为失败常见原因是列表里的测试结果已过期
 */
export function confirmSetDefault(
  target: StorageView,
  current: StorageView | undefined,
  onDone: () => void,
) {
  return confirm({
    title: i18n.t("admin:storage.confirmDefault", { name: target.name }),
    confirmLabel: i18n.t("admin:storage.setDefault"),
    description: current
      ? i18n.t("admin:storage.switchDefaultWithCurrent", {
          target: target.name,
          current: current.name,
          count: formatCount(current.asset_count),
        })
      : i18n.t("admin:storage.switchDefault", { name: target.name }),
    onConfirm: async () => {
      try {
        await setDefaultStorage(target.id);
      } catch (error) {
        onDone();
        throw error;
      }
      toast.success(i18n.t("admin:storage.defaultChanged"));
      onDone();
    },
  });
}

/**
 * 删除流程：先调删除预检。不可删时展示后端给的原因（框里禁用确认）；
 * 可删时弹确认框，说明桶里的文件不会被清理、密钥一并删除。
 * @param target 要删除的存储
 * @param onDone 删除成功后（刷新列表）
 */
export async function requestDeleteStorage(target: StorageView, onDone: () => void) {
  const check = await getStorageDeleteCheck(target.id);
  /* 只等预检；确认框打开后就返回，行上的“预检中”状态不用等用户点完 */
  if (!check.deletable) {
    void confirm({
      title: i18n.t("admin:storage.cannotDeleteNamed", { name: target.name }),
      destructive: true,
      confirmLabel: i18n.t("admin:storage.delete"),
      blockReason: check.reason || i18n.t("admin:storage.cannotDelete"),
      description:
        check.pending_uploads > 0 &&
        i18n.t("admin:storage.pendingUploads", { count: formatCount(check.pending_uploads) }),
    });
    return;
  }
  void confirm({
    title: i18n.t("admin:storage.confirmDelete", { name: target.name }),
    destructive: true,
    confirmLabel: i18n.t("admin:storage.delete"),
    description: i18n.t("admin:storage.deleteHint"),
    onConfirm: async () => {
      await deleteStorage(target.id);
      toast.success(i18n.t("admin:storage.removed", { name: target.name }));
      onDone();
    },
  });
}
