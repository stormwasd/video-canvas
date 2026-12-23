import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import type { AssetKind } from "@/api/asset-library/type";

/** 内容类型的筛选项：只有图片、视频、音频，没有文档 */
const ASSET_KINDS = ["image", "video", "audio"] as const;

/**
 * 内容类型标签：生成历史和个人资产库共用。
 * @param value 当前类型
 * @param onChange 切换类型
 * @param variant plain 选中加粗（资产页）；underline 选中带下划线（画布资产库弹框）
 */
export function AssetKindTabs({
  value,
  onChange,
  variant = "plain",
}: {
  value: AssetKind;
  onChange: (kind: AssetKind) => void;
  variant?: "plain" | "underline";
}) {
  const { t } = useTranslation("editor");
  return (
    <div
      data-slot="asset-kind-tabs"
      className="flex shrink-0 gap-0.5"
      role="group"
      aria-label={t("assetsUi.kind")}
    >
      {ASSET_KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={value === kind}
          onClick={() => onChange(kind)}
          className={cn(
            "text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 aria-pressed:text-foreground h-8 shrink-0 rounded-lg px-3 whitespace-nowrap transition-colors outline-none focus-visible:ring-3 aria-pressed:font-semibold",
            // 资产页工具条里是胶囊：选中态同 coding-standards 6.1（半透明底 + 细描边）
            variant === "plain" &&
              "hover:bg-chrome-hover aria-pressed:bg-chrome-hover aria-pressed:ring-chrome-border h-9 rounded-full px-4 aria-pressed:font-medium aria-pressed:ring-1",
            // 下划线只做 transform（scaleX），减少动态效果时不过渡
            variant === "underline" &&
              "after:bg-foreground relative rounded-md after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:origin-center after:scale-x-0 after:rounded-full after:transition-transform after:duration-150 motion-reduce:after:transition-none aria-pressed:after:scale-x-100",
          )}
        >
          {t(`assetsUi.${kind}`)}
        </button>
      ))}
    </div>
  );
}
