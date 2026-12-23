import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";

import {
  ADD_NODE_COLLISION,
  ADD_NODE_MENU_CONTENT_CLASS,
  AddNodeMenuBody,
} from "@/components/canvas/add-node-menu";
import { ChromeButton, ChromeTooltip } from "@/components/canvas/chrome/chrome";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ASSET_LIBRARY_ACTION, UPLOAD_ACTION } from "@/constants/canvas";
import type { NodeKind } from "@/types";

import { buildAddNodeItems } from "./add-node-items";

export function AddNodeButton({
  side,
  size = "lg",
  disabled,
  onAdd,
  onUpload,
  onOpenAssets,
}: {
  side: "right" | "top" | "bottom";
  size?: "default" | "lg";
  disabled?: boolean;
  onAdd: (kind: NodeKind) => void;
  onUpload: () => void;
  onOpenAssets: () => void;
}) {
  const { t } = useTranslation("editor");
  // 每次渲染重建，菜单文案跟随界面语言
  const items = buildAddNodeItems();
  return (
    <DropdownMenu modal={false}>
      <ChromeTooltip label={t("addNode.label")} side={side}>
        <DropdownMenuTrigger
          disabled={disabled}
          render={
            <ChromeButton
              variant="primary"
              size={size}
              className={size === "default" ? "w-8 [&_svg]:size-4" : undefined}
              aria-label={t("addNode.label")}
            />
          }
        >
          <Plus />
        </DropdownMenuTrigger>
      </ChromeTooltip>
      <DropdownMenuContent
        side={side}
        align="start"
        sticky
        collisionPadding={8}
        collisionAvoidance={ADD_NODE_COLLISION}
        sideOffset={14}
        className={ADD_NODE_MENU_CONTENT_CLASS}
      >
        <AddNodeMenuBody
          items={items}
          onSelect={(value) => {
            if (value === UPLOAD_ACTION) onUpload();
            else if (value === ASSET_LIBRARY_ACTION) onOpenAssets();
            else onAdd(value as NodeKind);
          }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
