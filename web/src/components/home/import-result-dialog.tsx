import type { ReactNode } from "react";
import { ImageOff, Unlink, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { summarizeImportReport, type ImportReport } from "@/utils/canvas/import-flow";

/**
 * 导入结果弹窗：画布已经导入成功，这里列出需要用户留意的项。
 * 只有「打开画布」会跳转，其他方式关闭就留在列表页。
 * @param report 导入报告，null 表示不显示
 * @param onClose 关闭
 * @param onOpen 打开新画布
 */
export function ImportResultDialog({
  report,
  onClose,
  onOpen,
}: {
  report: ImportReport | null;
  onClose: () => void;
  onOpen: () => void;
}) {
  return (
    <Dialog open={report !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        {report && <ReportBody report={report} onOpen={onOpen} />}
      </DialogContent>
    </Dialog>
  );
}

function ReportBody({ report, onOpen }: { report: ImportReport; onOpen: () => void }) {
  const { t } = useTranslation("home");
  const summary = summarizeImportReport(report);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("importResult.title", { count: summary.total })}</DialogTitle>
        <DialogDescription>{t("importResult.description")}</DialogDescription>
      </DialogHeader>
      <div className="grid max-h-[50vh] gap-2.5 overflow-y-auto">
        {summary.missing > 0 && (
          <Section
            icon={ImageOff}
            tone="warn"
            title={t("importResult.missing", { count: summary.missing })}
          >
            {report.assets.missing.map((item) => (
              <li key={`${item.nodeId}-${item.fileName}`}>
                {t("importResult.node")} <code>{item.nodeId}</code> · {item.fileName}
              </li>
            ))}
          </Section>
        )}
        {summary.edgesDropped > 0 && (
          <Section
            icon={Unlink}
            tone="info"
            title={t("importResult.edgesDropped", { count: summary.edgesDropped })}
          />
        )}
      </div>
      <DialogFooter>
        <Button onClick={onOpen}>{t("importResult.open")}</Button>
      </DialogFooter>
    </>
  );
}

/** 一类需要注意的项：警告（warn）用 status-warning 主题色打底，提示（info）用中性底色 */
function Section({
  icon: Icon,
  tone,
  title,
  children,
}: {
  icon: LucideIcon;
  tone: "warn" | "info";
  title: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "text-foreground flex gap-2.5 rounded-lg p-3",
        tone === "warn" ? "bg-status-warning/10" : "bg-muted/60",
      )}
    >
      {/* 浅色模式下 status-warning 作正文色对比度不够，只给图标用，文字保持前景色 */}
      <Icon className={cn("mt-0.5 size-4 shrink-0", tone === "warn" && "text-status-warning")} />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        {children && (
          <ul className="text-foreground/80 mt-1 list-disc space-y-0.5 pl-4 text-[13px] break-all">
            {children}
          </ul>
        )}
      </div>
    </div>
  );
}
