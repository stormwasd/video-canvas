import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "motion/react";
import {
  CircleArrowUp,
  KeyRound,
  PartyPopper,
  PlugZap,
  RadioTower,
  type LucideIcon,
} from "lucide-react";
import { useNavigate } from "react-router";

import { getPlugin } from "@/api/admin/ai";
import type { OverviewTodo } from "@/api/admin/ai/type";
import { Tag, toneClasses } from "@/components/admin-ui/tag";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DURATION, EASE_OUT, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { channelsPagePath } from "@/utils/admin/channel-route";
import { dialogEntry } from "@/utils/admin/dialog-entry";

import { GLASS_PANEL } from "@/components/admin-ui/glass";
import { openSecretDialog } from "../channels/secret-dialog";
import { confirmUpgradeModels } from "../plugins/upgrade-models";

const TODO_TONE = { bad: "danger", warn: "warning", info: "info" } as const;
const TODO_ICON: Record<OverviewTodo["action"]["kind"], LucideIcon> = {
  "set-key": KeyRound,
  "open-plugin": PlugZap,
  "open-channel": RadioTower,
  "upgrade-plugin": CircleArrowUp,
};

/**
 * 待处理清单：数据来自后端汇总（GET /admin/ai/overview 的 todos），文案由后端生成，前端只按 action.kind 处理：
 * set-key 就地设置 Key、upgrade-plugin 一键升级旧版模型（共用插件页的升级模型流程），
 * open-plugin 去插件页并打开该插件、open-channel 去渠道与模型主从页并选中该渠道。
 * - 修好之后清单重新计算，这一条向右淡出（DURATION.exit），其余行用 layout 补位；
 * - flash 变化时描边闪一下（总览顶部的“N 项待处理”点击后触发）；
 * - 没有写权限（非 super_admin）时按钮降级为“查看 / 去插件页”。
 * @param todos 待处理清单，没就绪时传空数组
 * @param ready 汇总已加载
 * @param canWrite 是否能管理渠道与插件
 * @param onChanged 就地修复（设置 Key、一键升级）成功后，刷新汇总
 * @param flash 每变一次闪一次描边，0 表示不闪
 */
export function TodoList({
  todos,
  ready,
  canWrite,
  onChanged,
  flash,
}: {
  todos: OverviewTodo[];
  ready: boolean;
  canWrite: boolean;
  onChanged: () => void;
  flash: number;
}) {
  const { t } = useTranslation("admin");
  const navigate = useNavigate();

  const run = async ({ action }: OverviewTodo) => {
    const channelKey = action.channel_key ?? "";
    const pluginKey = action.plugin_key ?? "";
    const openChannel = () => navigate(channelsPagePath({ channel: channelKey || undefined }));
    const openPlugin = () =>
      navigate("/admin/ai/plugins", { state: dialogEntry({ key: pluginKey }) });
    if (action.kind === "set-key") {
      // 待处理里的“设置 Key”一定是还没设置过 Key 的渠道，名字由后端一并带来
      if (canWrite && action.channel_key) {
        openSecretDialog({
          channelKey: action.channel_key,
          channelName: action.channel_name ?? action.channel_key,
          secretSet: false,
          onSaved: onChanged,
        });
        return;
      }
      openChannel();
    } else if (action.kind === "open-plugin") {
      openPlugin();
    } else if (action.kind === "upgrade-plugin") {
      if (canWrite && pluginKey) {
        // 升级要对照插件的全部版本，点了才取（按需，不预加载）；模型清单由升级流程自己取
        try {
          const plugin = await getPlugin(pluginKey);
          void confirmUpgradeModels({ plugin, onDone: onChanged });
          return;
        } catch {
          // 请求失败的全局 toast 已弹，退回到去插件页
        }
      }
      openPlugin();
    } else {
      openChannel();
    }
  };

  const label = ({ action }: OverviewTodo) =>
    action.kind === "set-key"
      ? canWrite
        ? t("screens.setKey")
        : t("screens.viewChannel")
      : action.kind === "open-plugin"
        ? t("screens.pluginsPage")
        : action.kind === "open-channel"
          ? t("screens.viewChannel")
          : canWrite
            ? t("screens.upgradeAll")
            : t("screens.pluginsPage");

  return (
    <Card
      data-slot="todo-list"
      className={cn(GLASS_PANEL, "@container/todo relative h-full gap-0 py-0")}
    >
      <CardHeader className="border-chrome-border flex flex-row items-center gap-2 border-b px-5 py-4">
        <CardTitle>{t("screens.toDo")}</CardTitle>
        {ready && <Tag className="tabular-nums">{todos.length}</Tag>}
      </CardHeader>

      {!ready && (
        <div className="space-y-2 p-5">
          <Skeleton className="h-10 rounded-2xl" />
          <Skeleton className="h-10 rounded-2xl" />
        </div>
      )}
      {ready && todos.length === 0 && (
        <div className="text-muted-foreground flex flex-1 flex-col items-center justify-center gap-2 p-10 text-sm">
          <PartyPopper className="size-5" />
          {t("screens.allClear")}
        </div>
      )}
      {ready && todos.length > 0 && (
        <ul>
          <AnimatePresence initial={false}>
            {todos.map((todo) => {
              const Icon = TODO_ICON[todo.action.kind];
              return (
                <motion.li
                  key={todo.id}
                  layout="position"
                  transition={SPRING}
                  exit={{
                    opacity: 0,
                    x: 8,
                    transition: { duration: DURATION.exit, ease: EASE_OUT },
                  }}
                  className="border-chrome-border grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 border-b px-5 py-3 last:border-b-0 @[18rem]/todo:grid-cols-[auto_minmax(0,1fr)_auto] @[18rem]/todo:items-center"
                >
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-full border",
                      toneClasses[TODO_TONE[todo.tone]],
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 self-center text-sm leading-snug wrap-anywhere">
                    {todo.text}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="col-start-2 row-start-2 justify-self-start rounded-full whitespace-nowrap @[18rem]/todo:col-start-3 @[18rem]/todo:row-start-1"
                    onClick={() => void run(todo)}
                  >
                    {label(todo)}
                  </Button>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      {flash > 0 && (
        <motion.span
          key={flash}
          aria-hidden
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 1, 1, 0] }}
          transition={{ duration: 1.2, times: [0, 0.1, 0.6, 1], ease: EASE_OUT }}
          className="pointer-events-none absolute inset-0 rounded-3xl ring-2 ring-amber-500"
        />
      )}
    </Card>
  );
}
