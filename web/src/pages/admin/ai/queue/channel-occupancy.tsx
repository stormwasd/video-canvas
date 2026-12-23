import { useTranslation } from "react-i18next";

import type { QueueChannel } from "@/api/admin/queue/type";
import { Tag } from "@/components/admin-ui/tag";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GLASS_PANEL } from "@/components/admin-ui/glass";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { channelRow } from "@/utils/admin/queue";

/**
 * 渠道占用表：每个渠道“占用 / 最大同时生成数”、等待名额数、最早等待时长和状态。
 * 能直接回答“为什么一直排队”。上限在「模型渠道」里改，这里只读；
 * 没有渠道在占用或等待时，表体显示“当前没有进行中的任务”。
 * @param channels 渠道占用
 * @param idle 整体空闲（没有任务在排队、占用）
 */
export function ChannelOccupancy({ channels, idle }: { channels: QueueChannel[]; idle: boolean }) {
  const { t } = useTranslation("admin");
  const rows = channels.map((channel) => channelRow(channel, t));

  return (
    <Card className={GLASS_PANEL} data-slot="channel-occupancy" size="sm">
      <CardHeader>
        <CardTitle>{t("queue.occupancy")}</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("screens.channel")}</TableHead>
              <TableHead>{t("queue.occupancyLimit")}</TableHead>
              <TableHead>{t("queue.waitingSlots")}</TableHead>
              <TableHead>{t("queue.oldestWait")}</TableHead>
              <TableHead>{t("screens.status")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {idle || rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground py-6 text-center">
                  {rows.length === 0 ? t("screens.noChannels") : t("queue.idle")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.key}>
                  <TableCell className="font-medium">{row.name}</TableCell>
                  <TableCell className="tabular-nums">{row.occupancy}</TableCell>
                  <TableCell>
                    {row.waiting > 0 ? (
                      <Tag tone="warning" className="tabular-nums">
                        {t("queue.waitingCount", { count: row.waiting })}
                      </Tag>
                    ) : (
                      <span className="text-muted-foreground tabular-nums">0</span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">
                    {row.oldestWait ?? "—"}
                  </TableCell>
                  <TableCell>
                    {row.full ? (
                      <Tag tone="warning">{t("screens.full")}</Tag>
                    ) : (
                      <Tag tone="success">{t("queue.available")}</Tag>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
