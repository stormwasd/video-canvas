import { useTranslation } from "react-i18next";
import type { QueueInstance } from "@/api/admin/queue/type";
import { Notice } from "@/components/admin-ui/notice";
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
import {
  formatAgo,
  formatStartedAt,
  instanceLoadText,
  isInstanceLost,
  lostInstances,
} from "@/utils/admin/queue";

/**
 * 实例列表：实例 ID、主机 · 版本、启动时间、心跳（在线 / 失联）、leader 标记、“处理中 / 并发”。
 * 有失联实例时在表上方显示告警条。
 * @param instances 工作实例
 * @param now 取到数据的时间（毫秒），相对时间据此计算
 */
export function InstanceTable({ instances, now }: { instances: QueueInstance[]; now: number }) {
  const { t, i18n } = useTranslation("admin");
  const lost = lostInstances(instances);

  return (
    <Card className={GLASS_PANEL} data-slot="instance-table" size="sm">
      <CardHeader>
        <CardTitle>{t("queue.instances")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {lost.length > 0 && (
          <Notice
            tone="danger"
            title={t("queue.lostAlert", {
              hosts: new Intl.ListFormat(i18n.resolvedLanguage).format(
                lost.map(({ hostname }) => hostname),
              ),
            })}
          >
            {t("queue.lostHint")}
          </Notice>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("queue.instanceId")}</TableHead>
              <TableHead>{t("queue.hostVersion")}</TableHead>
              <TableHead>{t("queue.started")}</TableHead>
              <TableHead>{t("queue.heartbeat")}</TableHead>
              <TableHead />
              <TableHead>{t("queue.instanceConcurrency")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {instances.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-muted-foreground py-6 text-center">
                  {t("queue.emptyInstances")}
                </TableCell>
              </TableRow>
            ) : (
              instances.map((instance) => {
                const gone = isInstanceLost(instance);
                const ago = formatAgo(instance.heartbeat_at, now, t);
                return (
                  <TableRow key={instance.id}>
                    <TableCell className="font-mono text-xs">{instance.id}</TableCell>
                    <TableCell>
                      {instance.hostname} · {instance.version}
                    </TableCell>
                    <TableCell className="text-muted-foreground tabular-nums">
                      {formatStartedAt(instance.started_at, now, t)}
                    </TableCell>
                    <TableCell>
                      <Tag tone={gone ? "danger" : "success"} className="tabular-nums">
                        {gone ? t("queue.lost") : t("screens.online")}
                        {ago && ` · ${ago}`}
                      </Tag>
                    </TableCell>
                    <TableCell>
                      {instance.is_leader && <Tag tone="info">{t("queue.leader")}</Tag>}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {instanceLoadText(instance.stats, !gone)}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
