import { useTranslation } from "react-i18next";
import { useEffect } from "react";
import { Logo } from "@/components/brand/logo";
import { ChromeButton } from "@/components/canvas/chrome/chrome";

import { useAdminStore } from "@/store/admin";

/** 快捷键 Ctrl/⌘ + J 是不是按下了：不带 Shift、Alt */
export function isAssistantHotkey(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.shiftKey &&
    !event.altKey &&
    event.key.toLowerCase() === "j"
  );
}

/** 全后台的 Ctrl/⌘ + J：展开或收起助手抽屉；浏览器自带的「下载」快捷键被它占用，所以要阻止默认行为 */
export function useAssistantHotkey(): void {
  const toggle = useAdminStore((s) => s.toggleAssistant);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !isAssistantHotkey(event) ||
        document.documentElement.hasAttribute("data-admin-tour-running")
      )
        return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);
}

/** 后台顶栏的小镜入口，展开时高亮。 */
export function AssistantTrigger() {
  const { t } = useTranslation("common");
  const open = useAdminStore((s) => s.assistantOpen);
  const toggle = useAdminStore((s) => s.toggleAssistant);
  return (
    <ChromeButton
      data-admin-tour="assistant"
      aria-expanded={open}
      aria-controls="admin-assistant"
      aria-label={t("brand.agent")}
      active={open}
      className="bg-chrome ring-chrome-border data-active:bg-chrome-hover h-10 gap-2 px-2.5 ring-1 backdrop-blur-xl backdrop-saturate-150"
      onClick={toggle}
    >
      <Logo size={18} className="text-foreground [&]:size-[18px]" />
      <span className="text-xs font-semibold">{t("brand.agent")}</span>
    </ChromeButton>
  );
}
