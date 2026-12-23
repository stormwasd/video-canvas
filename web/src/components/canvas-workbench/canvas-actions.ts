import i18n from "i18next";
import {
  Archive,
  ArrowLeft,
  CircleDashed,
  CircleHelp,
  FileDown,
  FolderOpen,
  Grip,
  Hand,
  History,
  Map as MapIcon,
  MousePointer2,
  Plus,
  Redo2,
  Search,
  Undo2,
} from "lucide-react";
import { createElement, type ReactNode } from "react";

import type { CanvasEditorApi } from "@/components/canvas-editor/editor-api";
import type { CanvasTool } from "@/components/canvas";
import type { CanvasBackground } from "@/store";
import type { ChromeSegmentItem } from "@/components/canvas/chrome/chrome";
import { MOD } from "@/components/canvas-editor/keys";
import type { CanvasCapability, CanvasSession, CanvasSessionState } from "./canvas-session";

/** 这些 create* 函数在渲染时调用，文案按当时的界面语言取，不要缓存结果 */
type ActionMetadata = {
  id: string;
  label: string;
  icon?: ReactNode;
  capability?: CanvasCapability;
  placement: "header" | "menu" | "editing" | "view" | "utility" | "danger";
  section?: "navigation";
  disabled?: (state: CanvasSessionState) => boolean;
  active?: boolean;
  shortcut?: string;
  tooltip?: boolean;
  tooltipLabel?: string;
  className?: string;
};

type ButtonControl = { control?: "button"; onInvoke: () => void | boolean | Promise<void> };
type AddNodeControl = {
  control: "add-node";
  onAdd: CanvasEditorApi["addAtCenter"];
  onUpload: CanvasEditorApi["uploadAtCenter"];
  onOpenAssets: CanvasEditorApi["openAssetPicker"];
};
type ToolControl = {
  control: "tools";
  toolValue: CanvasTool;
  toolItems: ChromeSegmentItem<CanvasTool>[];
  onToolChange: (tool: CanvasTool) => void;
};
type BackgroundControl = {
  control: "background";
  value: CanvasBackground;
  items: ChromeSegmentItem<CanvasBackground>[];
  onChange: (value: CanvasBackground) => void;
};
export type CanvasButtonAction = ActionMetadata & ButtonControl;
export type CanvasAction =
  | CanvasButtonAction
  | (ActionMetadata & (AddNodeControl | ToolControl | BackgroundControl));
type ResolvedMetadata = Omit<ActionMetadata, "disabled"> & { disabled: boolean };
export type ResolvedCanvasButton = ResolvedMetadata & { control?: "button"; invoke: () => void };
type ResolvedAction =
  | ResolvedCanvasButton
  | (ResolvedMetadata & (AddNodeControl | ToolControl | BackgroundControl));

export function createCanvasNavigationActions(
  session: CanvasSession,
  back?: { label: string; invoke: () => void },
): CanvasButtonAction[] {
  const actions: CanvasButtonAction[] = [
    {
      id: "back",
      label: back?.label ?? i18n.t("editor:actions.backToProjects"),
      icon: createElement(ArrowLeft),
      placement: "menu",
      section: "navigation",
      capability: back ? undefined : "leave",
      onInvoke: back?.invoke ?? session.commands.leave,
    },
  ];
  if (session.commands.createCanvas)
    actions.push({
      id: "new-canvas",
      label: i18n.t("editor:actions.newCanvas"),
      icon: createElement(Plus),
      placement: "menu",
      section: "navigation",
      capability: "create-canvas",
      disabled: (state) => !!state.creatingCanvas,
      onInvoke: session.commands.createCanvas,
    });
  return actions;
}

export function createCanvasExportAction(
  session: CanvasSession,
  exporting: boolean,
): CanvasButtonAction {
  return {
    id: "export",
    label: i18n.t("editor:actions.export"),
    icon: createElement(FileDown),
    placement: "menu",
    capability: "export",
    tooltip: true,
    disabled: () => exporting,
    onInvoke: session.commands.export,
  };
}

export function createCanvasArchiveAction(open: () => void): CanvasButtonAction {
  return {
    id: "archive",
    label: i18n.t("editor:actions.archive"),
    icon: createElement(Archive),
    placement: "danger",
    capability: "archive",
    tooltip: true,
    className: "text-destructive hover:text-destructive",
    onInvoke: open,
  };
}

export function createCanvasViewActions({
  background,
  changeBackground,
  minimap,
  toggleMinimap,
  openShortcuts,
  zoom,
}: {
  background: CanvasBackground;
  changeBackground: (value: CanvasBackground) => void;
  minimap: boolean;
  toggleMinimap: () => void;
  openShortcuts?: () => void;
  zoom: { increase: () => void; decrease: () => void; fit: () => void; reset: () => void };
}) {
  const placement = "view" as const;
  const segments: CanvasAction[] = [
    {
      id: "canvas-background",
      label: i18n.t("editor:actions.background"),
      placement,
      control: "background",
      value: background,
      items: [
        {
          value: "dots",
          label: i18n.t("editor:actions.backgroundDots"),
          icon: createElement(Grip),
        },
        {
          value: "none",
          label: i18n.t("editor:actions.backgroundNone"),
          icon: createElement(CircleDashed),
        },
      ],
      onChange: changeBackground,
    },
  ];
  const menus: CanvasButtonAction[] = [
    {
      id: "zoom",
      label: i18n.t("editor:actions.zoom"),
      icon: createElement(Search, { className: "size-3.5!" }),
      placement,
      onInvoke: () => {},
    },
  ];
  const zoomActions: CanvasButtonAction[] = [
    {
      id: "zoom-in",
      label: i18n.t("editor:actions.zoomIn"),
      placement,
      shortcut: openShortcuts && `${MOD}+`,
      onInvoke: zoom.increase,
    },
    {
      id: "zoom-out",
      label: i18n.t("editor:actions.zoomOut"),
      placement,
      shortcut: openShortcuts && `${MOD}−`,
      onInvoke: zoom.decrease,
    },
    {
      id: "zoom-fit",
      label: i18n.t("editor:actions.zoomFit"),
      placement,
      shortcut: openShortcuts && "⇧1",
      onInvoke: zoom.fit,
    },
    {
      id: "zoom-reset",
      label: i18n.t("editor:actions.zoomReset"),
      placement,
      shortcut: openShortcuts && "⇧0",
      onInvoke: zoom.reset,
    },
  ];
  const buttons: CanvasButtonAction[] = [
    {
      id: "minimap",
      label: i18n.t("editor:actions.minimap"),
      tooltipLabel: minimap
        ? i18n.t("editor:actions.hideMinimap")
        : i18n.t("editor:actions.showMinimap"),
      icon: createElement(MapIcon),
      placement,
      active: minimap,
      tooltip: true,
      onInvoke: toggleMinimap,
    },
  ];
  if (openShortcuts)
    buttons.push({
      id: "shortcuts",
      label: i18n.t("editor:actions.shortcuts"),
      icon: createElement(CircleHelp),
      placement,
      shortcut: "?",
      onInvoke: openShortcuts,
    });
  return { segments, menus, zoomActions, buttons };
}

export function createCanvasEditingActions(
  {
    commands,
    tasks,
  }: {
    commands: Pick<CanvasSession["commands"], "undo" | "redo" | "openTaskHistory">;
    tasks?: CanvasSession["tasks"];
  },
  editor: Pick<
    CanvasEditorApi,
    "addAtCenter" | "uploadAtCenter" | "openAssetPicker" | "tool" | "setTool"
  >,
  taskHistoryOpen = false,
) {
  const placement = "editing" as const;
  const assetClass = "max-sm:hidden";
  const actions: CanvasAction[] = [
    {
      id: "add-node",
      label: i18n.t("editor:actions.addNode"),
      placement,
      capability: "edit-graph",
      control: "add-node",
      onAdd: editor.addAtCenter,
      onUpload: editor.uploadAtCenter,
      onOpenAssets: editor.openAssetPicker,
    },
    {
      id: "canvas-tools",
      label: i18n.t("editor:actions.tools"),
      placement,
      capability: "edit-graph",
      control: "tools",
      toolValue: editor.tool,
      toolItems: [
        {
          value: "select",
          label: i18n.t("editor:actions.select"),
          shortcut: "V",
          icon: createElement(MousePointer2),
        },
        {
          value: "pan",
          label: i18n.t("editor:actions.pan"),
          shortcut: "H",
          icon: createElement(Hand),
        },
      ],
      onToolChange: editor.setTool,
    },
    {
      id: "undo",
      label: i18n.t("editor:actions.undo"),
      icon: createElement(Undo2),
      placement,
      capability: "undo",
      shortcut: `${MOD}Z`,
      disabled: (current) => !current.canUndo,
      onInvoke: commands.undo,
    },
    {
      id: "redo",
      label: i18n.t("editor:actions.redo"),
      icon: createElement(Redo2),
      placement,
      capability: "redo",
      shortcut: `⇧${MOD}Z`,
      disabled: (current) => !current.canRedo,
      onInvoke: commands.redo,
    },
    {
      id: "assets",
      label: i18n.t("editor:actions.assets"),
      icon: createElement(FolderOpen),
      placement,
      capability: "edit-graph",
      tooltip: true,
      className: assetClass,
      onInvoke: editor.openAssetPicker,
    },
  ];
  if (tasks) {
    actions.push({
      id: "task-history",
      label: i18n.t("editor:actions.taskHistory"),
      icon: createElement(History),
      placement,
      capability: "task-history",
      tooltip: true,
      className: assetClass,
      active: taskHistoryOpen,
      onInvoke: commands.openTaskHistory,
    });
  }
  return { actions };
}

export function resolveCanvasActions(
  state: CanvasSessionState,
  actions: readonly CanvasButtonAction[],
  placement: CanvasAction["placement"],
): ResolvedCanvasButton[];
export function resolveCanvasActions(
  state: CanvasSessionState,
  actions: readonly CanvasAction[],
  placement: CanvasAction["placement"],
): ResolvedAction[];
export function resolveCanvasActions(
  state: CanvasSessionState,
  actions: readonly CanvasAction[],
  placement: CanvasAction["placement"],
): ResolvedAction[] {
  return actions.flatMap<ResolvedAction>((action) => {
    if (action.placement !== placement) return [];
    if (action.capability && !state.capabilities.has(action.capability)) return [];
    const disabled = state.ended || (action.disabled?.(state) ?? false);
    const guard =
      <Args extends unknown[]>(invoke: (...args: Args) => unknown) =>
      (...args: Args) => {
        if (!disabled) void invoke(...args);
      };
    if (action.control === "add-node") {
      return [
        {
          ...action,
          disabled,
          onAdd: guard(action.onAdd),
          onUpload: guard(action.onUpload),
          onOpenAssets: guard(action.onOpenAssets),
        },
      ];
    }
    if (action.control === "tools") {
      return [{ ...action, disabled, onToolChange: guard(action.onToolChange) }];
    }
    if (action.control === "background") {
      return [{ ...action, disabled, onChange: guard(action.onChange) }];
    }
    return [{ ...action, disabled, invoke: guard(action.onInvoke) }];
  });
}
