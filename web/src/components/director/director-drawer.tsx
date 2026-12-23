import { useState, type ReactNode } from "react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/** 在当前工作台打开临时面板。关闭和尺寸变化均不写入桌面分栏偏好。 */
export function DirectorDrawer({
  title,
  side,
  icon,
  showLabel = false,
  children,
}: {
  title: string;
  side: "left" | "right" | "bottom";
  icon: ReactNode;
  showLabel?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        title={title}
        aria-label={title}
        className={cn(
          "hover:bg-muted focus-visible:ring-ring inline-flex h-8 shrink-0 items-center justify-center gap-2 rounded-md text-xs outline-none focus-visible:ring-2 [&_svg]:size-4",
          showLabel ? "px-3" : "w-8",
        )}
      >
        {icon}
        {showLabel && title}
      </SheetTrigger>
      <SheetContent
        data-director-menu=""
        side={side}
        showCloseButton={side !== "left"}
        className={cn(
          "dark bg-card text-foreground gap-0 overflow-hidden motion-reduce:transition-none",
          side === "bottom"
            ? "h-[min(65svh,23rem)] [&>section]:flex-1"
            : "w-[min(20rem,calc(100vw-3rem))] [&>aside]:flex-1",
        )}
      >
        {/* 左侧资产面板自带标题和关闭按钮。 */}
        <SheetTitle
          className={
            side === "left" ? "sr-only" : "flex h-12 shrink-0 items-center px-4 text-sm font-medium"
          }
        >
          {title}
        </SheetTitle>
        {children(() => setOpen(false))}
      </SheetContent>
    </Sheet>
  );
}
