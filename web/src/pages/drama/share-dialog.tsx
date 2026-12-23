import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowRightLeft,
  Copy,
  Ellipsis,
  Eye,
  FolderPlus,
  Pencil,
  UserRoundMinus,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { dramaSharing, type SharingMode, type Viewer } from "@/api/drama/share";
import type { CanvasSharingAdapter } from "@/components/canvas-workbench/canvas-session";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/admin-ui/dialog";
import { cn } from "@/lib/utils";
import type { DialogControl } from "@/store/dialog";

const canvasDetails = {
  view: "shareDialog.viewCanvas",
  editor: "shareDialog.editorCanvas",
  copy: "shareDialog.copyCanvas",
  transfer: "shareDialog.transferCanvas",
};

const modes = [
  {
    mode: "view",
    label: "shareDialog.viewLabel",
    Icon: Eye,
    detail: "shareDialog.viewDrama",
    action: "shareDialog.viewAction",
  },
  {
    mode: "copy",
    label: "shareDialog.copyLabel",
    Icon: Copy,
    detail: "shareDialog.copyDrama",
    action: "shareDialog.copyLabel",
  },
  {
    mode: "transfer",
    label: "shareDialog.transferLabel",
    Icon: ArrowRightLeft,
    detail: "shareDialog.transferDrama",
    action: "shareDialog.transferAction",
  },
] as const;

const collaborationModes = [
  modes[0],
  {
    mode: "editor",
    label: "shareDialog.editorLabel",
    Icon: Pencil,
    detail: "",
    action: "shareDialog.editorAction",
  },
  modes[1],
  modes[2],
] as const;

/**
 * 短剧共享弹窗：仅可查看 / 发送副本 / 转移所有权，右侧列出可查看的人。
 * 用 openDialog 打开（store/dialog），关闭时播完退出动画再移除。
 */
export function DramaShareDialog({
  id,
  title,
  canvasAdapter,
  transferred,
  open,
  onClose,
  onExited,
}: {
  id: string;
  title: string;
  canvasAdapter?: CanvasSharingAdapter;
  transferred: () => void;
} & DialogControl) {
  const { t } = useTranslation("collab");
  const canvas = !!canvasAdapter;
  const collaborative = canvasAdapter?.collaborative ?? false;
  const memberAdapter = canvasAdapter?.members;
  const api = memberAdapter ?? dramaSharing;
  const options = collaborative ? collaborationModes : modes;
  const [mode, setMode] = useState<SharingMode | "editor">("view");
  const [email, setEmail] = useState("");
  const [transfer, setTransfer] =
    useState<Awaited<ReturnType<CanvasSharingAdapter["prepareTransfer"]>>>();
  const confirm = !!transfer;
  const [busy, setBusy] = useState(false);
  const [members, setMembers] = useState<Viewer[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    void api.members(id).then(
      (items) => {
        if (active) {
          setMembers(items);
          setFailed(false);
        }
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [api, id, reload]);
  const submit = async () => {
    setBusy(true);
    try {
      const address = email.trim();
      const invite = mode === "view" || mode === "editor";
      if (mode === "transfer") {
        if (!transfer) {
          setTransfer(
            canvasAdapter
              ? await canvasAdapter.prepareTransfer(address)
              : { confirm: () => dramaSharing.submit(id, "transfer", address) },
          );
          return;
        }
        await transfer.confirm();
      } else if (canvasAdapter) {
        await canvasAdapter.submit(mode, address);
      } else if (mode !== "editor") {
        await dramaSharing.submit(id, mode, address);
      } else {
        return;
      }
      toast.success(
        mode === "editor"
          ? t("shareDialog.editorGranted")
          : mode === "view"
            ? t("shareDialog.viewerGranted")
            : mode === "copy"
              ? t("shareDialog.copySent")
              : t("shareDialog.ownershipTransferred"),
        canvas && !invite ? { description: t("shareDialog.personalCanvas") } : undefined,
      );
      if (mode === "transfer") transferred();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("shareDialog.failed"));
      setTransfer(undefined);
    } finally {
      setBusy(false);
    }
  };
  const changeMemberRole = async (item: Viewer) => {
    if (!memberAdapter) return;
    const role = item.role === "editor" ? "viewer" : "editor";
    setBusy(true);
    try {
      await memberAdapter.setRole(id, item.email, role);
      setMembers(
        (items) =>
          items?.map((member) =>
            member.id === item.id
              ? { ...member, role, canGenerate: false, canCopyToLibrary: false }
              : member,
          ) ?? null,
      );
      toast.success(
        role === "editor" ? t("shareDialog.editorGranted") : t("shareDialog.viewOnlySet"),
      );
    } finally {
      setBusy(false);
    }
  };
  const changeGeneration = async (item: Viewer) => {
    if (!memberAdapter) return;
    const canGenerate = !item.canGenerate;
    setBusy(true);
    try {
      await memberAdapter.setGeneration(id, item.id, canGenerate);
      setMembers(
        (items) =>
          items?.map((member) => (member.id === item.id ? { ...member, canGenerate } : member)) ??
          null,
      );
      toast.success(
        canGenerate ? t("shareDialog.generationGranted") : t("shareDialog.generationRevoked"),
      );
    } finally {
      setBusy(false);
    }
  };
  const changeLibraryPermission = async (item: Viewer) => {
    if (!memberAdapter) return;
    const canCopyToLibrary = !item.canCopyToLibrary;
    setBusy(true);
    try {
      await memberAdapter.setLibrary(id, item.id, canCopyToLibrary);
      setMembers(
        (items) =>
          items?.map((member) =>
            member.id === item.id ? { ...member, canCopyToLibrary } : member,
          ) ?? null,
      );
      toast.success(
        canCopyToLibrary ? t("shareDialog.libraryGranted") : t("shareDialog.libraryRevoked"),
      );
    } finally {
      setBusy(false);
    }
  };
  const remove = async (member: string) => {
    setBusy(true);
    try {
      await api.remove(id, member);
      setMembers((items) => items?.filter((item) => item.id !== member) ?? null);
      toast.success(collaborative ? t("shareDialog.accessRevoked") : t("shareDialog.viewRevoked"));
    } finally {
      setBusy(false);
    }
  };
  const selectedOption = options.find((item) => item.mode === mode);
  const transferImpact = members
    ? t(collaborative ? "shareDialog.memberImpact" : "shareDialog.viewerImpact", {
        count: members.length,
      })
    : t(collaborative ? "shareDialog.allMemberImpact" : "shareDialog.allViewerImpact");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      onOpenChangeComplete={(next) => !next && onExited()}
    >
      <DialogContent
        surface="glass"
        className={cn(
          "flex max-h-[min(90dvh,680px)] flex-col gap-0 overflow-hidden p-0 [corner-shape:squircle] sm:max-w-4xl",
          !collaborative && "h-[min(90dvh,620px)]",
        )}
      >
        <DialogHeader className="shrink-0 gap-1.5 px-6 pt-6 pb-5 sm:px-8">
          <DialogTitle className="truncate pr-8 text-xl font-semibold tracking-tight">
            {confirm ? t("shareDialog.transferConfirmTitle") : t("shareDialog.title", { title })}
          </DialogTitle>
          <DialogDescription>
            {confirm
              ? t(
                  canvas
                    ? "shareDialog.canvasTransferDescription"
                    : "shareDialog.dramaTransferDescription",
                  {
                    title,
                    email: email.trim(),
                    impact: transferImpact,
                  },
                )
              : canvas
                ? t("shareDialog.canvasDescription")
                : t("shareDialog.dramaDescription")}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="border-chrome-border grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start overflow-x-hidden overflow-y-auto overscroll-contain border-y [scrollbar-width:thin] sm:grid-cols-[minmax(0,1fr)_minmax(0,34%)]">
            <div className="min-w-0 px-5 py-5 sm:px-7">
              {confirm ? (
                <div className="ring-chrome-border flex items-center gap-4 rounded-2xl p-5 ring-1 [corner-shape:squircle]">
                  <ArrowRightLeft className="text-destructive size-5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-muted-foreground text-xs">{t("shareDialog.recipient")}</p>
                    <p className="truncate text-base font-medium">{email.trim()}</p>
                    {transfer?.revision !== undefined && (
                      <p className="text-muted-foreground text-xs">
                        {t("shareDialog.syncedRevision", { revision: transfer.revision })}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <fieldset disabled={busy} className="grid min-w-0 gap-5">
                  <label className="grid gap-2">
                    <span className="text-muted-foreground text-xs">
                      {t("shareDialog.recipientEmail")}
                    </span>
                    <Input
                      type="email"
                      required
                      maxLength={128}
                      placeholder="name@example.com"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      className="bg-chrome-hover border-chrome-border h-11 rounded-full px-4"
                    />
                  </label>
                  <fieldset className={cn("grid min-w-0 gap-2", collaborative && "md:grid-cols-2")}>
                    <legend className="text-muted-foreground mb-2 text-xs">
                      {t("shareDialog.shareMode")}
                    </legend>
                    {options.map(({ mode: value, label, detail, Icon }) => (
                      <label
                        key={value}
                        className={cn(
                          "ring-chrome-border has-focus-visible:ring-ring/50 flex min-w-0 cursor-pointer items-start gap-2.5 rounded-xl px-3 py-3 ring-1 transition-colors [corner-shape:squircle] has-focus-visible:ring-2",
                          mode === value
                            ? "bg-chrome-hover ring-foreground/40"
                            : "hover:bg-chrome-hover",
                        )}
                      >
                        <input
                          type="radio"
                          name="mode"
                          className="sr-only"
                          checked={mode === value}
                          onChange={() => setMode(value)}
                        />
                        <Icon
                          className={cn(
                            "mt-0.5 size-5 shrink-0",
                            mode === value ? "text-foreground" : "text-muted-foreground",
                          )}
                          aria-hidden="true"
                        />
                        <span className="grid gap-1">
                          <span className="text-sm font-medium">{t(label)}</span>
                          <span className="text-muted-foreground text-xs leading-5">
                            {canvas ? t(canvasDetails[value]) : t(detail)}
                          </span>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                </fieldset>
              )}
            </div>
            <section className="border-chrome-border flex min-w-0 flex-col border-t px-5 py-5 sm:border-t-0 sm:border-l">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-medium">
                {collaborative
                  ? t("shareDialog.collaborators")
                  : canvas
                    ? t("shareDialog.canvasViewers")
                    : t("shareDialog.dramaViewers")}
                {members && (
                  <span className="bg-chrome-hover text-muted-foreground rounded-full px-2 py-0.5 text-xs tabular-nums">
                    {members.length}
                  </span>
                )}
              </h3>
              {failed ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="self-start rounded-full"
                  onClick={() => {
                    setFailed(false);
                    setReload((value) => value + 1);
                  }}
                >
                  {t("shareDialog.reloadMembers")}
                </Button>
              ) : !members ? (
                <p className="text-muted-foreground text-sm">{t("shareDialog.loading")}</p>
              ) : members.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  {collaborative ? t("shareDialog.noMembers") : t("shareDialog.noViewers")}
                </p>
              ) : (
                members.map((item) => {
                  const name = canvas
                    ? item.username?.trim() || t("shareDialog.accountUnavailable")
                    : item.email;
                  return (
                    <div
                      key={item.id}
                      className="border-chrome-border flex min-h-12 items-center gap-2.5 border-b py-2.5 last:border-b-0"
                    >
                      <span
                        aria-hidden="true"
                        className="bg-chrome-hover ring-chrome-border grid size-8 shrink-0 place-items-center rounded-full text-xs font-medium uppercase ring-1"
                      >
                        {Array.from(name)[0]}
                      </span>
                      <div className="min-w-0 flex-1 text-sm">
                        <div className="font-medium wrap-anywhere">{name}</div>
                        {collaborative && (
                          <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
                            {item.role === "editor"
                              ? t("shareDialog.canEdit")
                              : t("shareDialog.viewLabel")}
                            {item.role === "editor" && item.canGenerate && (
                              <span>{t("shareDialog.canGenerate")}</span>
                            )}
                            {item.role === "editor" && item.canCopyToLibrary && (
                              <span>{t("shareDialog.canSaveAssets")}</span>
                            )}
                          </div>
                        )}
                      </div>
                      {collaborative ? (
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger
                            aria-label={t("shareDialog.manageAccess", { name })}
                            disabled={busy || confirm}
                            render={
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="text-muted-foreground rounded-full"
                              />
                            }
                          >
                            <Ellipsis />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="bg-chrome ring-chrome-border w-40 backdrop-blur-xl backdrop-saturate-150"
                          >
                            <DropdownMenuItem
                              onClick={() => void changeMemberRole(item).catch(() => undefined)}
                            >
                              {item.role === "editor" ? <Eye /> : <Pencil />}
                              {item.role === "editor"
                                ? t("shareDialog.makeViewOnly")
                                : t("shareDialog.allowEdit")}
                            </DropdownMenuItem>
                            {item.role === "editor" && (
                              <>
                                <DropdownMenuItem
                                  onClick={() => void changeGeneration(item).catch(() => undefined)}
                                >
                                  <Zap />
                                  {item.canGenerate
                                    ? t("shareDialog.revokeGeneration")
                                    : t("shareDialog.allowGeneration")}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() =>
                                    void changeLibraryPermission(item).catch(() => undefined)
                                  }
                                >
                                  <FolderPlus />
                                  {item.canCopyToLibrary
                                    ? t("shareDialog.revokeAssetSaving")
                                    : t("shareDialog.allowAssetSaving")}
                                </DropdownMenuItem>
                              </>
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => void remove(item.id).catch(() => undefined)}
                            >
                              <UserRoundMinus />
                              {t("shareDialog.removeMember")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy || confirm}
                          className="text-muted-foreground rounded-full"
                          onClick={() => void remove(item.id).catch(() => undefined)}
                        >
                          {t("shareDialog.remove")}
                        </Button>
                      )}
                    </div>
                  );
                })
              )}
            </section>
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-2 px-5 py-4 sm:px-7">
            <Button
              type="button"
              variant="ghost"
              className="h-10 rounded-full px-5"
              disabled={busy}
              onClick={() => (confirm ? setTransfer(undefined) : onClose())}
            >
              {confirm ? t("shareDialog.backToReview") : t("shareDialog.cancel")}
            </Button>
            <Button
              type="submit"
              variant={confirm ? "destructive" : "default"}
              className="h-10 rounded-full px-5"
              disabled={busy}
            >
              {busy
                ? t("shareDialog.processing")
                : confirm
                  ? t("shareDialog.confirmTransfer")
                  : selectedOption && t(selectedOption.action)}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
