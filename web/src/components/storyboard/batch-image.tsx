import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { ChromeButton } from "@/components/canvas/chrome/chrome";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Plan = { targets: string[]; missingScene: number };

/**
 * 弹窗标题栏里的「批量生成分镜图」（放在清透胶囊里）：只补没图的行，点了先确认要生成几张（会花积分）。
 * 要处理哪些行在点击那一刻现算，不随表格实时订阅；一张都不用生成时不弹确认，只提示一句。
 * @param plan 算出这次要生成的行，以及没写画面描述被跳过的行数
 * @param onConfirm 确认后开始生成这些行
 */
export function BatchImageButton({
  plan,
  onConfirm,
}: {
  plan: () => Plan;
  onConfirm: (shotIds: string[]) => void;
}) {
  const { t } = useTranslation("storyboard");
  const [open, setOpen] = useState(false);
  // 关闭动画期间文案还要在，所以计划单独存一份，不随 open 清空
  const [current, setCurrent] = useState<Plan>({ targets: [], missingScene: 0 });

  return (
    <>
      <ChromeButton
        title={t("batch.button")}
        aria-label={t("batch.button")}
        onClick={() => {
          const next = plan();
          if (next.targets.length === 0) {
            toast(
              next.missingScene
                ? t("batch.missingSceneOnly", { count: next.missingScene })
                : t("batch.allDone"),
            );
            return;
          }
          setCurrent(next);
          setOpen(true);
        }}
      >
        <span className="text-foreground text-sm">{t("batch.button")}</span>
      </ChromeButton>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("batch.confirmTitle", { count: current.targets.length })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("batch.confirmDescription")}
              {current.missingScene > 0 &&
                t("batch.skipMissingScene", { count: current.missingScene })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              autoFocus
              onClick={() => {
                setOpen(false);
                onConfirm(current.targets);
              }}
            >
              {t("batch.start")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
