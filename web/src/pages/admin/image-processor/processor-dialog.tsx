import { useTranslation } from "react-i18next";
import { useState } from "react";

import type { ProcessorPreset, ProcessorView } from "@/api/admin/image-processor/type.d";
import type { StorageOption } from "@/api/admin/storage/type.d";
import { ConfirmDialog } from "@/components/admin-ui/confirm-dialog";
import { Dialog, DialogContent } from "@/components/admin-ui/dialog";
import { useRetained } from "@/hooks/use-retained";
import type { BindingProcessor } from "@/utils/admin/image-processor";

import { ProcessorWizard, type WizardStep } from "./processor-wizard";

/** 弹窗打开的对象：新建（可预选存储），或编辑已有处理服务（带上打开时的视图，可直达某一步）。nonce 每次打开递增，用来重置向导 */
export type ProcessorDialogTarget = { nonce: number } & (
  | { kind: "new"; storageId?: number }
  | { kind: "edit"; id: number; view: ProcessorView; step?: WizardStep }
);

/**
 * 处理服务弹窗：包四步向导；关闭时有未保存修改先确认。
 * @param target 打开的对象，为空表示关闭
 * @param processors 全部处理服务的精简视图（判定存储占用）
 * @param presets 厂商预设
 * @param storages 全部存储
 * @param canWrite 是否有写权限
 * @param onChanged 处理服务在弹窗里保存 / 校验过了（页面据此重新拉取列表）
 * @param onPublished 发布成功后（页面负责刷新列表并关闭弹窗）
 * @param onClose 请求关闭
 */
export function ProcessorDialog({
  target,
  processors,
  presets,
  storages,
  canWrite,
  onChanged,
  onPublished,
  onClose,
}: {
  target: ProcessorDialogTarget | null;
  processors: BindingProcessor[];
  presets: ProcessorPreset[];
  storages: StorageOption[];
  canWrite: boolean;
  onChanged: (view: ProcessorView) => void;
  onPublished: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("admin");
  const [dirty, setDirty] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const shown = useRetained(target);
  const processor = shown?.kind === "edit" ? shown.view : undefined;

  const requestClose = () => {
    if (dirty) setConfirmClose(true);
    else onClose();
  };

  return (
    <>
      <Dialog open={!!target} onOpenChange={(next) => !next && requestClose()}>
        <DialogContent className="flex h-[min(90svh,880px)] max-w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
          {shown && (shown.kind === "new" || processor) && (
            <ProcessorWizard
              key={shown.nonce}
              initial={processor ?? null}
              startStorageId={shown.kind === "new" ? shown.storageId : undefined}
              startStep={shown.kind === "edit" ? shown.step : undefined}
              presets={presets}
              storages={storages}
              processors={processors}
              canWrite={canWrite}
              onChanged={onChanged}
              onPublished={onPublished}
              onDirtyChange={setDirty}
              onClose={requestClose}
            />
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmClose}
        title={t("imageProcessor.discardTitle")}
        description={t("imageProcessor.discardDescription")}
        confirmLabel={t("imageProcessor.discard")}
        destructive
        onConfirm={() => {
          setConfirmClose(false);
          setDirty(false);
          onClose();
        }}
        onCancel={() => setConfirmClose(false)}
      />
    </>
  );
}
