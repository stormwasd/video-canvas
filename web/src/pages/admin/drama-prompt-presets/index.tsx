import { useTranslation } from "react-i18next";
import { useEffect, useState, type ReactNode } from "react";
import { Copy, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import {
  changeAdminPresetState,
  listAdminPresets,
  saveAdminPreset,
  type AdminPreset,
  type AdminPresetGroup,
  type PresetAction,
  type PresetInput,
  type PresetStatus,
} from "@/api/admin/drama-prompt-preset";
import { DRAMA_ERR, isDramaError } from "@/api/drama/errors";
import type { PromptStep } from "@/api/drama/type";
import { confirm } from "@/components/admin-ui/confirm-dialog";
import { DataPage, DataPanel, DataPanelBody } from "@/components/admin-ui/data-panel";
import { FilterSelect } from "@/components/admin-ui/filter-select";
import { LoadFailed } from "@/components/admin-ui/load-failed";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderHeading,
  PageHeaderTitle,
} from "@/components/admin-ui/page-header";
import { RowIconAction, RowMoreMenu } from "@/components/admin-ui/row-icon-action";
import { Segmented, SegmentedItem } from "@/components/admin-ui/segmented";
import { StatusLabel } from "@/components/admin-ui/status-dot";
import { TableSkeletonRows } from "@/components/admin-ui/table-skeleton-rows";
import { TableToolbar, TableToolbarCount } from "@/components/admin-ui/table-toolbar";
import { Tag } from "@/components/admin-ui/tag";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PROMPT_STEPS } from "@/utils/drama/prompts";

import { PresetEditor, type PresetEdit } from "./preset-editor";

const presetStatuses = ["enabled", "disabled", "archived"] as const;
const actionKeys = {
  enable: "enable",
  disable: "disable",
  archive: "archive",
  default: "makeDefault",
} as const;
const headClass = "text-muted-foreground px-3 text-xs";
const columnCount = 5;

function PresetTable({
  rows,
  defaultId,
  loading,
  onEdit,
  onAction,
  emptyContent,
}: {
  rows: AdminPreset[];
  defaultId: string | undefined;
  loading: boolean;
  onEdit: (edit: PresetEdit) => void;
  onAction: (row: AdminPreset, action: PresetAction) => void;
  emptyContent: ReactNode;
}) {
  const { t } = useTranslation("admin");
  return (
    <Table aria-busy={loading}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={headClass}>{t("screens.template")}</TableHead>
          <TableHead className={headClass}>{t("screens.purpose")}</TableHead>
          <TableHead className={headClass}>{t("screens.status")}</TableHead>
          <TableHead className={headClass}>{t("screens.updatedBy")}</TableHead>
          <TableHead className="text-muted-foreground px-3 text-right text-xs">
            {t("screens.actions")}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {loading ? (
          <TableSkeletonRows columns={columnCount} />
        ) : rows.length === 0 ? (
          <TableRow className="hover:bg-transparent">
            <TableCell
              colSpan={columnCount}
              className="text-muted-foreground h-32 text-center text-sm"
            >
              {emptyContent}
            </TableCell>
          </TableRow>
        ) : (
          rows.map((row) => {
            const isDefault = row.id === defaultId;
            const available = row.status !== "archived";
            const enabled = row.status === "enabled";
            return (
              <TableRow key={row.id}>
                <TableCell className="h-14 min-w-32 px-3 py-3 whitespace-normal font-medium">
                  <div className="flex max-w-64 flex-wrap items-center gap-1.5">
                    <span className="min-w-0 wrap-anywhere">{row.name}</span>
                    {isDefault && <Tag tone="info">{t("screens.default")}</Tag>}
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground min-w-32 max-w-72 px-3 py-3 text-xs wrap-anywhere whitespace-normal">
                  {row.description || "—"}
                </TableCell>
                <TableCell className="px-3 py-3">
                  <StatusLabel tone={enabled ? "success" : "neutral"}>
                    {t(`screens.${row.status}`)}
                  </StatusLabel>
                </TableCell>
                <TableCell className="text-muted-foreground px-3 py-3 text-xs tabular-nums">
                  <time dateTime={row.updated_at}>{new Date(row.updated_at).toLocaleString()}</time>
                  <div>
                    {row.updated_by
                      ? t("screens.adminId", { id: row.updated_by })
                      : t("screens.system")}
                  </div>
                </TableCell>
                <TableCell className="px-3 py-3">
                  <div className="flex items-center justify-end gap-1">
                    {available && (
                      <RowIconAction
                        label={t("screens.edit")}
                        target={row.name}
                        onClick={() => onEdit({ row })}
                      >
                        <Pencil />
                      </RowIconAction>
                    )}
                    <RowIconAction
                      label={t("screens.copy")}
                      target={row.name}
                      onClick={() => onEdit({ row, copy: true })}
                    >
                      <Copy />
                    </RowIconAction>
                    {available && !isDefault && (
                      <RowMoreMenu label={t("screens.rowMore", { name: row.name })}>
                        {enabled && (
                          <DropdownMenuItem onClick={() => onAction(row, "default")}>
                            {t("screens.makeDefault")}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          onClick={() => onAction(row, enabled ? "disable" : "enable")}
                        >
                          {enabled ? t("screens.disable") : t("screens.enable")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => onAction(row, "archive")}
                        >
                          {t("screens.archive")}
                        </DropdownMenuItem>
                      </RowMoreMenu>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })
        )}
      </TableBody>
    </Table>
  );
}

export default function DramaPresetsPage() {
  const { t } = useTranslation("admin");
  const [step, setStep] = useState<PromptStep>("plan");
  const [filter, setFilter] = useState<PresetStatus | "">("");
  const [edit, setEdit] = useState<PresetEdit | null>(null);
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<{ request: number; groups: AdminPresetGroup[] | null }>();
  const reload = () => setRequest((value) => value + 1);

  useEffect(() => {
    let active = true;
    void listAdminPresets().then(
      (groups) => {
        if (active) setResult({ request, groups });
      },
      () => {
        if (active) setResult({ request, groups: null });
      },
    );
    return () => {
      active = false;
    };
  }, [request]);

  const loading = result?.request !== request;
  const group = result?.groups?.find((item) => item.step === step);
  const rows =
    !loading && group?.default_id
      ? group.items.filter((item) => !filter || item.status === filter)
      : [];
  const save = async (id: string | undefined, input: PresetInput) => {
    try {
      await saveAdminPreset(step, id, input);
      setEdit(null);
      reload();
      toast.success(t("screens.promptSaved"));
    } catch (cause) {
      if (isDramaError(cause, DRAMA_ERR.presetChanged)) reload();
      throw cause;
    }
  };

  const onAction = (row: AdminPreset, action: PresetAction) => {
    if (!group) return;
    const current = group.items.find((item) => item.id === group.default_id);
    void confirm({
      title: t("screens.actionTitle", {
        action: t(`screens.${actionKeys[action]}`),
        name: row.name,
      }),
      description:
        action === "default"
          ? t("screens.defaultPromptHint", { from: current?.name ?? "—", to: row.name })
          : action === "enable"
            ? t("screens.enablePromptHint")
            : t("screens.disablePromptHint"),
      confirmLabel: t(`screens.${actionKeys[action]}`),
      destructive: action === "archive",
      onConfirm: async () => {
        try {
          await changeAdminPresetState(
            step,
            row.id,
            action,
            action === "default" ? group.revision : row.revision,
          );
          reload();
          toast.success(t("screens.actionDone", { action: t(`screens.${actionKeys[action]}`) }));
        } catch (cause) {
          reload();
          throw cause;
        }
      },
    });
  };

  return (
    <DataPage>
      <PageHeader>
        <PageHeaderHeading>
          <PageHeaderTitle>{t("screens.dramaPrompts")}</PageHeaderTitle>
        </PageHeaderHeading>
        <PageHeaderActions>
          {group?.original_body && (
            <Button
              variant="outline"
              disabled={loading}
              onClick={() => setEdit({ copy: true, originalBody: group.original_body })}
            >
              {t("screens.copyOriginal")}
            </Button>
          )}
          <Button disabled={!group || loading || !group.default_id} onClick={() => setEdit({})}>
            <Plus />
            {t("screens.createPrompt")}
          </Button>
        </PageHeaderActions>
      </PageHeader>
      <DataPanel>
        <TableToolbar>
          <div className="max-w-full overflow-x-auto p-0.5">
            <Segmented aria-label={t("screens.promptCategory")} className="whitespace-nowrap">
              {PROMPT_STEPS.map(({ key }) => (
                <SegmentedItem
                  key={key}
                  active={key === step}
                  onClick={() => {
                    setStep(key);
                    setFilter("");
                  }}
                >
                  {t(`screens.${key === "video" ? "videoPrompt" : key}`)}
                </SegmentedItem>
              ))}
            </Segmented>
          </div>
          <FilterSelect
            aria-label={t("screens.filterStatus")}
            value={filter}
            options={[
              ["", t("screens.allStatus")],
              ...presetStatuses.map((value) => [value, t(`screens.${value}`)] as const),
            ]}
            onValueChange={(value) => setFilter(value as PresetStatus | "")}
          />
          {!loading && group?.default_id && (
            <TableToolbarCount shown={rows.length} total={group.items.length} />
          )}
        </TableToolbar>
        <DataPanelBody>
          <PresetTable
            rows={rows}
            defaultId={group?.default_id}
            loading={loading}
            onEdit={setEdit}
            onAction={onAction}
            emptyContent={
              !group ? (
                <LoadFailed onRetry={reload} />
              ) : !group.default_id ? (
                <span role="status">{t("screens.presetsDisabled")}</span>
              ) : (
                t("screens.noPrompts")
              )
            }
          />
        </DataPanelBody>
      </DataPanel>
      <PresetEditor step={step} edit={edit} onClose={() => setEdit(null)} onSave={save} />
    </DataPage>
  );
}
