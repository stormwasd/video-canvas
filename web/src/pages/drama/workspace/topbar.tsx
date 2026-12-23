import { useTranslation } from "react-i18next";
import { useSharedWorkspace } from "@/hooks/use-shared-workspace";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CloudAlert,
  CloudCheck,
  Loader2,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { Link, useNavigate } from "react-router";
import { dramaSharing } from "@/api/drama/share";
import { confirm } from "@/components/admin-ui/confirm-dialog";

import { ChromePill, ChromeSeparator } from "@/components/canvas/chrome/chrome";
import { useAgentModel } from "@/components/drama/agent-model-picker";
import { ModelLogo } from "@/components/model-logo";
import { ProjectCreditUsagePill } from "@/components/project-credit-usage";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { useDramaStyles } from "@/hooks/use-drama-styles";
import { cn } from "@/lib/utils";
import { CreditsPill } from "@/components/canvas-workbench/canvas-account-toolbar";
import { CUSTOM_STYLE_KEY } from "@/utils/drama/options";
import type { StageHints, WorkspaceStage } from "@/utils/drama/stages";

import { useWorkspace } from "./context";
import { TaskPill } from "./job-bar";
import { StageTabs } from "./stage-tabs";
import { CanvasImportDialog } from "./canvas-import-dialog";
import type { SaveSummary } from "./use-workspace";

const SAVE_LABEL: Record<SaveSummary, { icon: React.ReactNode; tone?: string }> = {
  saved: { icon: <CloudCheck className="size-3.5" /> },
  saving: { icon: <Loader2 className="size-3.5 animate-spin" /> },
  error: {
    icon: <CloudAlert className="size-3.5" />,
    tone: "text-destructive",
  },
  conflict: {
    icon: <CloudAlert className="size-3.5" />,
    tone: "text-status-warning",
  },
};

/** 项目名：失焦或回车保存，空名恢复原名 */
function TitleInput() {
  const { drama, patch, reportSave } = useWorkspace();
  const [value, setValue] = useState(drama.title);
  const lastRemote = useRef(drama.title);
  // 服务端名字变了（别处改的）且自己没在编辑：跟着换
  useEffect(() => {
    if (drama.title !== lastRemote.current) {
      lastRemote.current = drama.title;
      setValue(drama.title);
    }
  }, [drama.title]);

  const commit = () => {
    const next = value.trim();
    if (!next) {
      setValue(drama.title);
      return;
    }
    if (next === drama.title) return;
    reportSave("title", "saving");
    patch({ title: next })
      .then(() => reportSave("title", "saved"))
      .catch(() => {
        setValue(drama.title);
        reportSave("title", "saved");
      });
  };

  return (
    <input
      value={value}
      maxLength={64}
      aria-label="项目名"
      onChange={(event) => setValue(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          setValue(drama.title);
          event.currentTarget.blur();
        }
      }}
      className="hover:bg-muted focus:bg-muted focus-visible:ring-ring/50 font-display h-8 w-44 min-w-0 rounded-lg bg-transparent px-2 text-sm font-bold tracking-wide outline-none focus-visible:ring-2 max-sm:w-28 max-[25rem]:w-full"
    />
  );
}

/**
 * 这部短剧的画风 / 比例 / Agent 模型：画风、比例在首页新建时选定，进了工作台只显示、不能改
 * （改了会让前后生成的资产不一致）；整个胶囊点开「项目设置」（Agent 模型、资产图片模型、提示词）。
 */
function ProjectSettings({ onSettings }: { onSettings: () => void }) {
  const { drama } = useWorkspace();
  const { styles } = useDramaStyles();
  const agent = useAgentModel(drama.textModel);
  const style =
    drama.styleKey === CUSTOM_STYLE_KEY
      ? "自定义画风"
      : (styles.find((item) => item.key === drama.styleKey)?.name ?? "画风");
  const item = "flex h-8 items-center gap-1.5 px-3 text-[13px] whitespace-nowrap";
  return (
    <ChromePill className="mr-1 max-xl:hidden">
      <button
        type="button"
        aria-label="项目设置"
        title={
          drama.styleKey === CUSTOM_STYLE_KEY ? `${drama.styleCustom}（点开项目设置）` : "项目设置"
        }
        onClick={onSettings}
        className="hover:bg-chrome-hover focus-visible:ring-ring/50 flex items-center rounded-full transition-colors outline-none focus-visible:ring-2"
      >
        <span className={item}>
          <SlidersHorizontal className="size-3.5" />
          {style}
        </span>
        <ChromeSeparator />
        <span className={cn(item, "tabular-nums")}>{drama.ratio || "比例未定"}</span>
        <ChromeSeparator />
        <span className={item}>
          {agent.model && !agent.stale && (
            <ModelLogo
              vendor={agent.model.vendor}
              name={agent.label}
              className="size-4 rounded-[5px]"
            />
          )}
          <span className="max-w-40 truncate">{agent.label}</span>
        </span>
      </button>
    </ChromePill>
  );
}

/**
 * 工作台顶栏：左边返回列表 + 项目名（可改）+ 保存状态，中间是工序标签，
 * 右边是画风 / 比例 / Agent 模型（点开项目设置）、明暗、积分。
 * 三列：右列至少是自己的内容宽度（minmax(max-content,1fr)），宽屏时和左列等宽、标签居中；
 * 窗口变窄时由左列（项目名）让位。左右强制等宽的话，右列装不下就会向左溢出、压在标签上。
 */
export function Topbar({
  stage,
  hints,
  onStage,
  onPalette,
  onSettings,
  onGo,
}: {
  stage: WorkspaceStage;
  hints: StageHints;
  onStage: (stage: WorkspaceStage) => void;
  onPalette: () => void;
  /** 打开「项目设置」 */
  onSettings: () => void;
  /** 任务面板里点集号：跳到这一步对应的工序页和集 */
  onGo: (stage: WorkspaceStage, ep?: number) => void;
}) {
  const { save, drama } = useWorkspace();
  const { t } = useTranslation("home");
  const navigate = useNavigate();
  const shared = useSharedWorkspace();
  const status = SAVE_LABEL[save];
  return (
    <header className="border-border bg-chrome relative z-30 grid h-14 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)] items-center gap-3 border-b px-3 backdrop-blur-xl max-md:h-auto max-md:grid-cols-[minmax(4rem,1fr)_auto_auto] max-md:gap-1 max-md:py-1.5">
      <div className="flex min-w-0 items-center max-md:contents">
        <div className="flex min-w-0 items-center gap-1 max-md:col-start-1 max-md:row-start-1 max-[25rem]:col-span-full">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("dramaWorkspace.back")}
            render={<Link to={shared ? "/canvases?scope=shared-drama" : "/drama"} />}
          >
            <ArrowLeft />
          </Button>
          {shared ? <strong className="truncate">{drama.title}</strong> : <TitleInput />}
          <span
            role="status"
            className={cn(
              "text-muted-foreground ml-1 inline-flex shrink-0 items-center gap-1 text-xs whitespace-nowrap",
              !shared && "max-lg:hidden",
              status.tone,
            )}
          >
            {!shared && status.icon}
            {shared
              ? t("dramaWorkspace.viewOnly")
              : t(
                  save === "error"
                    ? "dramaWorkspace.saveError"
                    : save === "conflict"
                      ? "dramaWorkspace.saveConflict"
                      : `dramaWorkspace.${save}`,
                )}
          </span>
          {shared && (
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                if (
                  !(await confirm({
                    title: "退出这部短剧的共享？",
                    description: drama.title,
                    confirmLabel: "退出共享",
                  }))
                )
                  return;
                await dramaSharing.remove(drama.id, "me");
                navigate("/canvases?scope=shared-drama", { replace: true });
              }}
            >
              退出共享
            </Button>
          )}
        </div>
        {!shared && (
          <div className="contents max-md:col-start-3 max-md:row-start-2 max-md:block max-md:empty:hidden max-lg:[&_[data-slot=task-pill]]:max-w-28 max-md:[&_[data-slot=task-pill]]:ml-0 max-md:[&_[data-slot=task-pill]]:max-w-20 max-[25rem]:row-start-3">
            <TaskPill onGo={onGo} />
          </div>
        )}
      </div>
      <div className="justify-self-center max-md:col-span-2 max-md:col-start-1 max-md:row-start-2 max-md:max-w-full max-md:overflow-x-auto max-md:p-px max-md:[scrollbar-width:none] max-[25rem]:row-start-3">
        <StageTabs stage={stage} hints={hints} onChange={onStage} />
      </div>
      <div className="flex min-w-0 items-center justify-end gap-0.5 max-md:col-span-2 max-md:col-start-2 max-md:row-start-1 max-md:flex-wrap max-sm:[&_[data-slot=chrome-button]]:px-1.5 max-[25rem]:col-span-full max-[25rem]:col-start-1 max-[25rem]:row-start-2">
        {/* 画风 / 比例 / 模型：这里只显示；点开进项目设置，模型在那里改 */}
        {!shared && <ProjectSettings onSettings={onSettings} />}
        {!shared && <CanvasImportDialog key={drama.id} />}
        <Button
          variant="ghost"
          size="sm"
          aria-label="命令面板"
          title="命令面板（⌘K）"
          hidden={!!shared}
          disabled={!!shared}
          onClick={onPalette}
          className="text-muted-foreground max-2xl:hidden"
        >
          <Search />
          <kbd className="bg-muted rounded px-1 font-mono text-[11px]">⌘K</kbd>
        </Button>
        <ThemeToggle />
        {!shared && <ProjectCreditUsagePill scope="drama" projectId={drama.id} />}
        <CreditsPill />
      </div>
    </header>
  );
}
