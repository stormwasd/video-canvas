import { useAdminConfigChanged } from "@/hooks/use-admin-config-changed";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";

import type { ProcessorView } from "@/api/admin/image-processor/type.d";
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
import { OptionSelect } from "@/components/admin-ui/option-select";
import { TableToolbar, TableToolbarCount } from "@/components/admin-ui/table-toolbar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAdminStore } from "@/store/admin";
import { canManageInfra } from "@/utils/admin/role";

import { ReadOnlyNotice } from "../shared";
import { confirmDelete, confirmDisable, confirmRollback } from "./processor-actions";
import { ProcessorDialog, type ProcessorDialogTarget } from "./processor-dialog";
import { ProcessorTable } from "./processor-table";
import { useImageProcessors } from "./use-image-processors";

/**
 * 图片服务管理页：处理服务列表 + 弹窗（四步向导）。存储视角（哪个存储启用了图片处理）在存储配置页的「图片处理」列，那里的「启用」跳到本页并带 ?new=<存储 ID>。
 * 写操作（新建、编辑、校验、发布、回滚、停用、删除）只对 super_admin 渲染，admin 只读；
 * 请求错误的全局提示由拦截器弹，这里不重复。
 */
export default function ImageProcessorPage() {
  const { t } = useTranslation("admin");
  const statusOptions = [
    { value: "all", label: t("imageProcessor.allStates") },
    { value: "published", label: t("imageProcessor.published") },
    { value: "draft", label: t("imageProcessor.draft") },
    { value: "disabled", label: t("imageProcessor.disabled") },
  ];
  const role = useAdminStore((state) => state.role);
  const canWrite = canManageInfra(role);
  const list = useImageProcessors();
  const { items: processors, presets, storages, bindings, status, reload } = list;
  const [target, setTarget] = useState<ProcessorDialogTarget | null>(null);
  /** 每次打开弹窗递增，让向导重新初始化 */
  const nonceRef = useRef(0);

  const open = useCallback(
    (next: DistributiveOmit<ProcessorDialogTarget, "nonce">) =>
      setTarget({ ...next, nonce: ++nonceRef.current }),
    [],
  );
  const refresh = useCallback(() => void reload(), [reload]);
  useAdminConfigChanged("image_processor", () => void reload());

  /** 存储配置页的「启用」带 ?new=<存储 ID> 跳过来：数据就绪后打开新建弹窗并预选该存储，随即清掉参数 */
  const [params, setParams] = useSearchParams();
  const newStorage = params.get("new");
  useEffect(() => {
    if (newStorage === null || status !== "ready") return;
    setParams({}, { replace: true });
    if (canWrite) open({ kind: "new", storageId: Number(newStorage) || undefined });
  }, [newStorage, status, canWrite, open, setParams]);

  const actions = {
    onOpen: (processor: ProcessorView) => open({ kind: "edit", id: processor.id, view: processor }),
    onVerify: (processor: ProcessorView) =>
      open({ kind: "edit", id: processor.id, view: processor, step: 4 }),
    onRollback: (processor: ProcessorView) => void confirmRollback(processor, refresh),
    onDisable: (processor: ProcessorView) => void confirmDisable(processor, refresh),
    onDelete: (processor: ProcessorView) => void confirmDelete(processor, refresh),
  };

  return (
    <DataPage>
      <PageHeader>
        <PageHeaderHeading>
          <PageHeaderTitle>{t("imageProcessor.title")}</PageHeaderTitle>
        </PageHeaderHeading>
        {canWrite && (
          <PageHeaderActions>
            <Button disabled={status !== "ready"} onClick={() => open({ kind: "new" })}>
              <Plus />
              {t("imageProcessor.create")}
            </Button>
          </PageHeaderActions>
        )}
      </PageHeader>

      {!canWrite && <ReadOnlyNotice className="mb-4" what={t("imageProcessor.permission")} />}

      {status === "error" && (
        <EmptyState>
          <EmptyStateTitle className="text-destructive">
            {t("imageProcessor.failed")}
          </EmptyStateTitle>
          <EmptyStateActions>
            <Button variant="outline" size="sm" onClick={() => void reload()}>
              {t("imageProcessor.retry")}
            </Button>
          </EmptyStateActions>
        </EmptyState>
      )}

      {status !== "error" && (
        <div className="flex min-h-0 flex-1 flex-col">
          <section
            aria-label={t("imageProcessor.services")}
            className="flex min-h-0 flex-1 flex-col"
          >
            <DataPanel className={cn(list.refreshing && "opacity-60")}>
              <TableToolbar>
                <ListSearch
                  value={list.q}
                  onCommit={list.setQ}
                  placeholder={t("imageProcessor.search")}
                />
                <OptionSelect
                  aria-label={t("imageProcessor.statusFilter")}
                  size="sm"
                  className="w-32"
                  value={list.filters.status ?? "all"}
                  onValueChange={(value) => list.setFilter("status", value)}
                  options={statusOptions}
                />
                <TableToolbarCount shown={processors.length} total={list.total} />
              </TableToolbar>
              <DataPanelBody>
                {status === "loading" || processors.length > 0 ? (
                  <ProcessorTable
                    processors={processors}
                    presets={presets}
                    canWrite={canWrite}
                    loading={status === "loading"}
                    actions={actions}
                  />
                ) : (
                  <EmptyState>
                    <EmptyStateTitle>
                      {list.filtering ? t("imageProcessor.noMatch") : t("imageProcessor.empty")}
                    </EmptyStateTitle>
                    {list.filtering && (
                      <EmptyStateActions>
                        <Button variant="outline" size="sm" onClick={list.clear}>
                          {t("imageProcessor.clear")}
                        </Button>
                      </EmptyStateActions>
                    )}
                  </EmptyState>
                )}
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
          </section>
        </div>
      )}

      <ProcessorDialog
        target={target}
        processors={bindings}
        presets={presets}
        storages={storages}
        canWrite={canWrite}
        onChanged={() => undefined}
        onPublished={() => {
          setTarget(null);
          refresh();
        }}
        onClose={() => {
          setTarget(null);
          refresh();
        }}
      />
    </DataPage>
  );
}

/** 对联合类型的每个分支分别去掉字段（Omit 会把联合压扁） */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
