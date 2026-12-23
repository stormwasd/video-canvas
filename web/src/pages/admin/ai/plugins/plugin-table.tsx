import { CircleArrowUp, Trash2, Upload, X } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { PluginListItem } from "@/api/admin/ai/type.d";
import { DataPanel, DataPanelBody, DataPanelPagination } from "@/components/admin-ui/data-panel";
import { EmptyState, EmptyStateActions, EmptyStateTitle } from "@/components/admin-ui/empty-state";
import { FilterSelect } from "@/components/admin-ui/filter-select";
import { ListSearch } from "@/components/admin-ui/list-search";
import { ReasonTooltip } from "@/components/admin-ui/reason-tooltip";
import { RowAction } from "@/components/admin-ui/row-action";
import { RowMoreMenu } from "@/components/admin-ui/row-icon-action";
import { Tag } from "@/components/admin-ui/tag";
import { TableToolbar, TableToolbarCount } from "@/components/admin-ui/table-toolbar";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { vendorOf } from "@/utils/admin/plugin";

import { KindFilter, KindTag } from "../kind";
import type { useAdminList } from "../../use-admin-list";

/** admin 看到的写操作置灰时的原因（置灰而不是隐藏，让运营知道这里有这个能力） */
export const SUPER_ONLY = "仅 super_admin 可用";

/** 状态筛选：启用 / 停用，外加“有旧版模型”（有模型的协议固定在旧版本上，可以升级） */

/**
 * 插件页的表格：搜索、筛选、分页都在服务端；点整行打开插件弹窗。
 * 列：插件（名称 + 厂商 · key）、能力（同步 / 异步）、最新版本、模型（在用 / 旧版）、启用、操作（升级模型 + 更多）。
 * 写操作（启停、升级模型、上传、删除）只有 super_admin 能做：admin 看到的是置灰的按钮并写明原因，不隐藏。
 */
export function PluginTable({
  list,
  canWrite,
  toggling,
  onOpen,
  onUpload,
  onToggle,
  onUpgrade,
  onDelete,
}: {
  /** 插件分页列表（useAdminList）：当页的行、总数、搜索 / 筛选 / 翻页 */
  list: ReturnType<typeof useAdminList<PluginListItem>>;
  /** 是否是 super_admin；false 时写操作置灰 */
  canWrite: boolean;
  /** 正在启停的插件 key */
  toggling: string | null;
  onOpen: (key: string) => void;
  onUpload: () => void;
  onToggle: (plugin: PluginListItem, enabled: boolean) => void;
  onUpgrade: (plugin: PluginListItem) => void;
  onDelete: (plugin: PluginListItem) => void;
}) {
  const { t } = useTranslation("admin");
  const SOURCE_OPTIONS = [
    ["", t("screens.allSources")],
    ["builtin", t("screens.builtin")],
    ["uploaded", t("screens.uploaded")],
  ] as const;
  const STATUS_OPTIONS = [
    ["", t("screens.allStatus")],
    ["on", t("screens.enabled")],
    ["off", t("screens.disabled")],
    ["outdated", t("screens.outdated")],
  ] as const;
  const { items: rows, state: status } = list;
  const columns = 6;

  if (status === "ready" && list.total === 0 && !list.filtering) {
    return (
      <EmptyState>
        <EmptyStateTitle>{t("ai.noPlugins")}</EmptyStateTitle>
        <EmptyStateActions>
          <ReasonTooltip reason={canWrite ? null : SUPER_ONLY}>
            <Button disabled={!canWrite} onClick={onUpload}>
              <Upload />
              {t("ai.uploadPlugin")}
            </Button>
          </ReasonTooltip>
        </EmptyStateActions>
      </EmptyState>
    );
  }

  return (
    <DataPanel>
      <TableToolbar>
        <ListSearch
          value={list.q}
          onCommit={list.setQ}
          placeholder={t("ai.searchPlugin")}
          className="[&_input]:h-8"
        />
        <KindFilter
          value={list.filters.kind ?? ""}
          onChange={(value) => list.setFilter("kind", value)}
          slideId="plugin-kind"
        />
        <FilterSelect
          aria-label={t("ai.filterSource")}
          value={list.filters.source ?? ""}
          onValueChange={(value) => list.setFilter("source", value)}
          options={SOURCE_OPTIONS}
        />
        <FilterSelect
          aria-label={t("ai.filterByStatus")}
          value={list.filters.status ?? ""}
          onValueChange={(value) => list.setFilter("status", value)}
          options={STATUS_OPTIONS}
        />
        {list.filtering && (
          <RowAction onClick={list.clear}>
            <X />
            {t("ai.resetFilters")}
          </RowAction>
        )}
        <TableToolbarCount shown={rows.length} total={list.total} />
      </TableToolbar>

      <DataPanelBody>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="text-muted-foreground px-3 text-xs">{t("ai.plugin")}</TableHead>
              <TableHead className="text-muted-foreground px-3 text-xs max-md:hidden">
                {t("ai.capabilities")}
              </TableHead>
              <TableHead className="text-muted-foreground px-3 text-xs">
                {t("ai.latestVersion")}
              </TableHead>
              <TableHead className="text-muted-foreground px-3 text-xs">{t("ai.models")}</TableHead>
              <TableHead className="text-muted-foreground px-3 text-xs">
                {t("ai.enabled")}
              </TableHead>
              <TableHead className="text-muted-foreground px-3 text-right text-xs">
                {t("ai.actions")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {status === "loading" &&
              Array.from({ length: 3 }, (_, index) => (
                <TableRow key={index}>
                  <TableCell colSpan={columns} className="px-3 py-3">
                    <Skeleton className="h-9" />
                  </TableCell>
                </TableRow>
              ))}
            {status === "error" && (
              <TableRow>
                <TableCell colSpan={columns} className="text-destructive h-32 text-center">
                  {t("screens.loadFailed")}
                  <button type="button" className="ml-1 underline" onClick={list.reload}>
                    {t("screens.retry")}
                  </button>
                </TableCell>
              </TableRow>
            )}
            {status === "ready" && rows.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={columns}
                  className="text-muted-foreground h-32 text-center text-sm"
                >
                  {t("screens.noPluginMatches")}
                </TableCell>
              </TableRow>
            )}
            {status === "ready" &&
              rows.map((plugin) => {
                const latest = plugin.versions.find((v) => v.version === plugin.latest_version);
                const endpoints = Object.entries(latest?.meta?.endpoints ?? {});
                const vendor = vendorOf(latest?.meta);
                const outdated = plugin.outdated_model_count;
                const upgradeDeny = !canWrite
                  ? SUPER_ONLY
                  : outdated === 0
                    ? t("ai.noPinnedOldModels")
                    : null;
                return (
                  <TableRow
                    key={plugin.key}
                    data-plugin={plugin.key}
                    className="cursor-pointer"
                    onClick={() => onOpen(plugin.key)}
                  >
                    <TableCell className="px-3 py-3">
                      <div className="flex max-w-64 items-center gap-1.5">
                        <button
                          type="button"
                          className="focus-visible:ring-ring/50 min-w-0 rounded text-left font-medium outline-none focus-visible:ring-[3px]"
                        >
                          <span className="block truncate">{plugin.name}</span>
                        </button>
                        {plugin.source === "builtin" && (
                          <Tag className="shrink-0">{t("ai.builtin")}</Tag>
                        )}
                      </div>
                      <div className="text-muted-foreground max-w-64 truncate text-xs">
                        {vendor && `${vendor} · `}
                        <span className="font-mono">{plugin.key}</span>
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-3 max-md:hidden">
                      {endpoints.length === 0 ? (
                        <span className="text-muted-foreground text-xs">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-x-3 gap-y-1">
                          {endpoints.map(([kind, endpoint]) => (
                            <span key={kind} className="inline-flex items-center gap-1">
                              <KindTag kind={kind} />
                              <span className="text-muted-foreground text-[11px]">
                                {endpoint?.mode === "async" ? t("ai.async") : t("ai.sync")}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="px-3 py-3 font-mono text-xs">
                      {plugin.latest_version ? `v${plugin.latest_version}` : "—"}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-xs whitespace-nowrap tabular-nums">
                      {plugin.model_count > 0 ? (
                        <>
                          {t("screens.modelsInUse", { count: plugin.model_count })}
                          {outdated > 0 && (
                            <>
                              {" · "}
                              <Tag tone="warning">{t("ai.outdatedCount", { count: outdated })}</Tag>
                            </>
                          )}
                        </>
                      ) : (
                        <span className="text-muted-foreground">{t("ai.unused")}</span>
                      )}
                    </TableCell>
                    <TableCell className="px-3 py-3" onClick={(event) => event.stopPropagation()}>
                      <ReasonTooltip reason={canWrite ? null : SUPER_ONLY}>
                        <Switch
                          checked={plugin.enabled}
                          disabled={!canWrite || toggling === plugin.key}
                          aria-label={`${plugin.enabled ? t("screens.disable") : t("screens.enable")}插件 ${plugin.name}`}
                          onCheckedChange={(checked) => onToggle(plugin, checked)}
                        />
                      </ReasonTooltip>
                    </TableCell>
                    <TableCell className="px-3 py-3" onClick={(event) => event.stopPropagation()}>
                      <div className="flex items-center justify-end gap-0.5">
                        <ReasonTooltip reason={upgradeDeny}>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!!upgradeDeny}
                            aria-label={t("screens.upgradeModelName", { name: plugin.name })}
                            onClick={() => onUpgrade(plugin)}
                          >
                            <CircleArrowUp />
                            {t("screens.upgradeModels")}
                            {outdated > 0 && `（${outdated}）`}
                          </Button>
                        </ReasonTooltip>
                        <RowMoreMenu label={`${plugin.name} 的更多操作`}>
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={!canWrite}
                            onClick={() => onDelete(plugin)}
                          >
                            <Trash2 />
                            {t("screens.deletePlugin")}
                            {!canWrite && `（${SUPER_ONLY}）`}
                          </DropdownMenuItem>
                        </RowMoreMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
          </TableBody>
        </Table>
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
  );
}
