import { useTranslation } from "react-i18next";
import { useAdminConfigChanged } from "@/hooks/use-admin-config-changed";
import { Plus } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { checkStorage } from "@/api/admin/storage";
import type { StorageView } from "@/api/admin/storage/type.d";
import { EmptyState, EmptyStateActions, EmptyStateTitle } from "@/components/admin-ui/empty-state";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderHeading,
  PageHeaderTitle,
} from "@/components/admin-ui/page-header";
import {
  DataPage,
  DataPanel,
  DataPanelBody,
  DataPanelPagination,
} from "@/components/admin-ui/data-panel";
import { ListSearch } from "@/components/admin-ui/list-search";
import { TableToolbar, TableToolbarCount } from "@/components/admin-ui/table-toolbar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminStore } from "@/store/admin";
import { canManageInfra } from "@/utils/admin/role";
import { probeSummary } from "@/utils/admin/storage-probe";

import { ReadOnlyNotice } from "../shared";
import { DefaultStorageCard, LocalDefaultNotice } from "./default-card";
import { confirmSetDefault, requestDeleteStorage } from "./storage-dialogs";
import { StorageDialog, type StorageDialogTarget } from "./storage-dialog";
import { StorageTable } from "./storage-table";
import { useStorageProcessing } from "./use-storage-processing";
import { useStorages } from "./use-storages";

/**
 * 存储配置页：默认存储卡片 + 存储列表 + 弹窗（新建 / 编辑）。
 * 写操作（新建、编辑、测试、设为默认、删除）只对 super_admin 渲染，admin 只读；
 * 请求错误的全局提示由拦截器弹，这里不重复。
 */
export default function StoragePage() {
  const { t } = useTranslation("admin");
  const role = useAdminStore((state) => state.role);
  const canWrite = canManageInfra(role);
  const list = useStorages();
  const processing = useStorageProcessing();
  const { items: storages, presets, state: status, reload, defaultStorage: current } = list;
  useAdminConfigChanged("storage", () => void reload());
  const [target, setTarget] = useState<StorageDialogTarget | null>(null);
  /** 正在测试或做删除预检的存储，对应行的按钮转圈并禁用 */
  const [busyId, setBusyId] = useState<number | null>(null);

  const check = useCallback(
    async (storage: StorageView) => {
      setBusyId(storage.id);
      try {
        const result = await checkStorage(storage.id);
        const summary = probeSummary(result);
        if (result.ok) toast.success(t("storage.passedNamed", { name: storage.name }));
        else toast.error(t("storage.failedNamed", { name: storage.name, hint: summary.text }));
        await reload();
      } catch {
        // 请求失败的全局 toast 已弹，行上的按钮在 finally 里恢复
      } finally {
        setBusyId(null);
      }
    },
    [reload, t],
  );

  const remove = useCallback(
    async (storage: StorageView) => {
      setBusyId(storage.id);
      try {
        await requestDeleteStorage(storage, () => void reload());
      } catch {
        // 删除预检失败的全局 toast 已弹
      } finally {
        setBusyId(null);
      }
    },
    [reload],
  );

  return (
    <DataPage>
      <PageHeader>
        <PageHeaderHeading>
          <PageHeaderTitle>{t("storage.title")}</PageHeaderTitle>
        </PageHeaderHeading>
        {canWrite && (
          <PageHeaderActions>
            <Button disabled={status !== "ready"} onClick={() => setTarget({ kind: "new" })}>
              <Plus />
              {t("storage.create")}
            </Button>
          </PageHeaderActions>
        )}
      </PageHeader>

      {!canWrite && <ReadOnlyNotice className="mb-4" what={t("storage.writeActions")} />}

      {status === "error" && (
        <EmptyState>
          <EmptyStateTitle className="text-destructive">{t("storage.loadFailed")}</EmptyStateTitle>
          <EmptyStateActions>
            <Button variant="outline" size="sm" onClick={() => void reload()}>
              {t("storage.retry")}
            </Button>
          </EmptyStateActions>
        </EmptyState>
      )}

      {status !== "error" && (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          {current?.provider === "local" && <LocalDefaultNotice />}
          {status === "loading" && <Skeleton className="h-24 shrink-0 rounded-xl" />}
          {current && <DefaultStorageCard storage={current} presets={presets} />}
          <DataPanel className={cn(list.refreshing && "opacity-60")}>
            <TableToolbar>
              <ListSearch value={list.q} onCommit={list.setQ} placeholder={t("storage.search")} />
              <TableToolbarCount shown={storages.length} total={list.total} />
            </TableToolbar>
            <DataPanelBody>
              <StorageTable
                storages={storages}
                presets={presets}
                processors={processing.processors}
                processorPresets={processing.presets}
                canWrite={canWrite}
                loading={status === "loading"}
                busyId={busyId}
                filtering={list.filtering}
                onClearFilters={list.clear}
                actions={{
                  onOpen: (storage) => setTarget({ kind: "edit", id: storage.id, view: storage }),
                  onCheck: (storage) => void check(storage),
                  onSetDefault: (storage) =>
                    void confirmSetDefault(storage, current ?? undefined, () => void reload()),
                  onDelete: (storage) => void remove(storage),
                }}
              />
            </DataPanelBody>
            {status === "ready" && (
              <DataPanelPagination
                page={list.page}
                pageSize={list.pageSize}
                total={list.total}
                onPageChange={list.setPage}
                onPageSizeChange={list.setPageSize}
              />
            )}
          </DataPanel>
        </div>
      )}

      <StorageDialog
        target={target}
        storages={storages}
        presets={presets}
        canWrite={canWrite}
        onSaved={() => {
          setTarget(null);
          void reload();
        }}
        onChanged={() => void reload()}
        onClose={() => setTarget(null)}
      />
    </DataPage>
  );
}
