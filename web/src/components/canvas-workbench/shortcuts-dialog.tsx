import { useTranslation } from "react-i18next";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

import { MOD } from "@/components/canvas-editor/keys";

/** 快捷键 id；说明文案在 editor:shortcuts.items.<id>，按键里有文字的在 editor:shortcuts.keys.<id> */
type ShortcutId =
  | "generate"
  | "focusPrompt"
  | "undoRedo"
  | "save"
  | "copyPaste"
  | "group"
  | "renameGroup"
  | "delete"
  | "tools"
  | "zoom"
  | "fit"
  | "deselect"
  | "openShortcuts";

/** 按键：字符串原样显示；"text" 表示按键里有文字，需要翻译 */
const SHORTCUTS: [ShortcutId, string | "text"][] = [
  ["generate", `${MOD}↵`],
  ["focusPrompt", "↵"],
  ["undoRedo", `${MOD}Z / ⇧${MOD}Z`],
  ["save", `${MOD}S`],
  ["copyPaste", `${MOD}C / ${MOD}V / ${MOD}D`],
  ["group", `${MOD}G / ⇧${MOD}G`],
  ["renameGroup", "text"],
  ["delete", "⌫"],
  ["tools", "text"],
  ["zoom", `${MOD}+ / ${MOD}−`],
  ["fit", "⇧1 / ⇧0"],
  ["deselect", "Esc"],
  ["openShortcuts", "?"],
];

const VIEW_SHORTCUTS = new Set<ShortcutId>(["zoom", "fit", "openShortcuts"]);

export function ShortcutsDialog({
  open,
  onOpenChange,
  scope = "personal",
  canGenerate = true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope?: "personal" | "editor" | "viewer";
  canGenerate?: boolean;
}) {
  const { t } = useTranslation("editor");
  const shortcuts = SHORTCUTS.filter(([id]) =>
    scope === "viewer" ? VIEW_SHORTCUTS.has(id) : canGenerate || id !== "generate",
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        variant="chrome"
        className="flex max-h-[min(88svh,620px)] flex-col sm:max-w-md"
      >
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle>{t("shortcuts.title")}</DialogTitle>
        </DialogHeader>
        <dl className="grid min-h-0 grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-center gap-x-3 gap-y-2.5 overflow-y-auto text-sm sm:gap-x-6">
          {shortcuts.map(([id, keys]) => (
            <div key={id} className="contents">
              <dt className="text-muted-foreground">{t(`shortcuts.items.${id}`)}</dt>
              <dd>
                <kbd className="bg-chrome-hover rounded-md px-2 py-0.5 font-mono text-xs">
                  {keys !== "text"
                    ? keys
                    : id === "renameGroup"
                      ? t("shortcuts.keys.renameGroup")
                      : t("shortcuts.keys.tools")}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
