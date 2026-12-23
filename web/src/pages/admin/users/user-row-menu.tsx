import { useTranslation } from "react-i18next";
import i18n from "i18next";
import { KeyRound, OctagonX, Shield } from "lucide-react";
import { type ReactNode } from "react";

import { resetUserPassword } from "@/api/admin/users";
import type { UserRole } from "@/api/admin/users/type.d";
import { confirm } from "@/components/admin-ui/confirm-dialog";
import { CopyButton } from "@/components/admin-ui/copy-button";
import { ReasonTooltip } from "@/components/admin-ui/reason-tooltip";
import { RowMoreMenu } from "@/components/admin-ui/row-icon-action";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/admin-ui/dialog";
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { openDialog, type DialogControl } from "@/store/dialog";
import { denyReason, USER_ROLE_LABEL, type Actor } from "@/utils/admin/user-rules";

import type { ActionUser, UserActions } from "./use-user-actions";

const ROLES: UserRole[] = ["user", "admin", "super_admin"];

/** 重置密码后展示临时密码：只显示这一次，关闭后无法再查看 */
function TempPasswordDialog({
  username,
  password,
  open,
  onClose,
  onExited,
}: { username: string; password: string } & DialogControl) {
  const { t } = useTranslation("admin");
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      onOpenChangeComplete={(next) => !next && onExited()}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t("userManagement.tempPasswordTitle", { name: username })}</DialogTitle>
          <DialogDescription>{t("userManagement.tempPasswordHint")}</DialogDescription>
        </DialogHeader>
        <div className="bg-muted flex items-center gap-2 rounded-lg border px-3 py-2.5">
          <code className="flex-1 font-mono text-base tabular-nums select-all">{password}</code>
          <CopyButton text={password} label={t("userManagement.copyTempPassword")} />
        </div>
        <DialogFooter>
          <Button onClick={onClose}>{t("userManagement.recorded")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** 重置密码：先确认，成功后弹出临时密码（后端会让该用户已登录的设备立即失效） */
async function requestResetPassword(user: ActionUser) {
  let password = "";
  const ok = await confirm({
    title: i18n.t("admin:userManagement.passwordResetConfirm", { name: user.username }),
    description: i18n.t("admin:userManagement.resetSessions"),
    confirmLabel: i18n.t("admin:userManagement.generateTempPassword"),
    onConfirm: async () => {
      password = (await resetUserPassword(user.id)).temp_password;
    },
  });
  if (ok && password) openDialog(TempPasswordDialog, { username: user.username, password });
}

/**
 * 行末与弹窗「⋯」共用的菜单项（查看详情、并发上限、封禁 / 启用已在行内按钮和弹窗操作行上，这里只留其余的）。
 * 无权限的项禁用而不是隐藏，hover 用 ReasonTooltip 写原因；「封禁并取消 N 个任务」只在有进行中任务时出现。
 */
function UserMenuItems({
  user,
  actor,
  actions,
}: {
  user: ActionUser;
  actor: Actor | null;
  actions: UserActions;
}) {
  const { t } = useTranslation("admin");
  const banDeny = denyReason(actor, user, "ban");
  const roleDeny = denyReason(actor, user, "role");
  const resetDeny = denyReason(actor, user, "reset");
  const disabled = user.status === "disabled";
  const canCancel = !disabled && user.active_tasks > 0;

  const guarded = (reason: string | null, node: ReactNode) => (
    <ReasonTooltip reason={reason} className="block w-full">
      <div className="w-full">{node}</div>
    </ReasonTooltip>
  );

  return (
    <>
      {canCancel && (
        <>
          <DropdownMenuGroup>
            {guarded(
              banDeny,
              <DropdownMenuItem
                variant="destructive"
                disabled={!!banDeny}
                onClick={() => void actions.banAndCancel(user)}
              >
                <OctagonX />
                {t("userManagement.banAndCancelCount", { count: user.active_tasks })}
              </DropdownMenuItem>,
            )}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
        </>
      )}
      <DropdownMenuGroup>
        {guarded(
          roleDeny,
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={!!roleDeny}>
              <Shield />
              {t("userManagement.changeRole")}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="min-w-36">
              <DropdownMenuRadioGroup
                value={user.role}
                onValueChange={(value) => {
                  if (value !== user.role) void actions.changeRole(user, value as UserRole);
                }}
              >
                {ROLES.map((role) => (
                  <DropdownMenuRadioItem key={role} value={role}>
                    {USER_ROLE_LABEL[role]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>,
        )}
        {guarded(
          resetDeny,
          <DropdownMenuItem disabled={!!resetDeny} onClick={() => void requestResetPassword(user)}>
            <KeyRound />
            {t("userManagement.resetPasswordButton")}
          </DropdownMenuItem>,
        )}
      </DropdownMenuGroup>
    </>
  );
}

/**
 * 「⋯」菜单按钮 + 菜单，用在表格行末和弹窗操作行。
 */
function UserRowMenu({
  user,
  actor,
  actions,
}: {
  user: ActionUser;
  actor: Actor | null;
  actions: UserActions;
}) {
  const { t } = useTranslation("admin");
  return (
    <RowMoreMenu
      label={t("userManagement.moreUserActions", { name: user.username })}
      className="w-60"
    >
      <UserMenuItems user={user} actor={actor} actions={actions} />
    </RowMoreMenu>
  );
}

export { UserRowMenu };
