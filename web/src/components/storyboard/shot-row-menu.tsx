import { useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Copy,
  Ellipsis,
  Image,
  RefreshCw,
  Trash2,
  Video,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** 菜单项：行高 40px（编码规范 6.1） */
const ITEM_CLASS =
  "hover:bg-chrome-hover focus-visible:bg-chrome-hover flex h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-sm outline-none [&_svg]:size-4";

/**
 * 行操作菜单（设计 §3.5）：上方 / 下方插入、复制、删除。
 * 删除要二次确认：菜单原位换成「删除第 N 镜？」，不弹全屏确认框。
 */
export function ShotRowMenu({
  number,
  onInsert,
  onDuplicate,
  onRemove,
  onGenerateImage,
  hasImageNode,
  onGenerateVideo,
  hasVideoNode,
}: {
  number: number;
  onInsert: (side: "before" | "after") => void;
  onDuplicate: () => void;
  onRemove: () => void;
  /** 生成分镜图 / 重新生成：给不靠悬停的键盘用户一条路径 */
  onGenerateImage: () => void;
  /** 这一行已经关联了图片节点：菜单项叫「重新生成分镜图」 */
  hasImageNode: boolean;
  /** 生成视频 / 重新生成视频 */
  onGenerateVideo: () => void;
  /** 这一行已经建过视频节点：菜单项叫「重新生成视频」 */
  hasVideoNode: boolean;
}) {
  const { t } = useTranslation("storyboard");
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setConfirming(false);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("menu.label", { number })}
            className="nodrag text-muted-foreground opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100"
          />
        }
      >
        <Ellipsis />
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="end"
        className="bg-chrome ring-chrome-border w-48 gap-0 rounded-2xl p-1 shadow-lg ring-1 backdrop-blur-xl backdrop-saturate-150"
      >
        {confirming ? (
          <div className="flex flex-col gap-3 p-3">
            <p className="text-sm font-medium">{t("menu.confirmRemove", { number })}</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                {t("actions.cancel")}
              </Button>
              <Button variant="destructive" size="sm" onClick={run(onRemove)}>
                {t("actions.delete")}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <button type="button" className={ITEM_CLASS} onClick={run(onGenerateImage)}>
              {hasImageNode ? <RefreshCw /> : <Image />}
              {hasImageNode ? t("menu.regenerateImage") : t("menu.generateImage")}
            </button>
            <button type="button" className={ITEM_CLASS} onClick={run(onGenerateVideo)}>
              <Video />
              {hasVideoNode ? t("menu.regenerateVideo") : t("menu.generateVideo")}
            </button>
            <div role="separator" className="bg-chrome-border mx-2 my-1 h-px" />
            <button type="button" className={ITEM_CLASS} onClick={run(() => onInsert("before"))}>
              <ArrowUpToLine />
              {t("menu.insertAbove")}
            </button>
            <button type="button" className={ITEM_CLASS} onClick={run(() => onInsert("after"))}>
              <ArrowDownToLine />
              {t("menu.insertBelow")}
            </button>
            <button type="button" className={ITEM_CLASS} onClick={run(onDuplicate)}>
              <Copy />
              {t("menu.duplicate")}
            </button>
            <div role="separator" className="bg-chrome-border mx-2 my-1 h-px" />
            <button
              type="button"
              className={cn(ITEM_CLASS, "text-destructive")}
              onClick={() => setConfirming(true)}
            >
              <Trash2 />
              {t("menu.remove")}
            </button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
