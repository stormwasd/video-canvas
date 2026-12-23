import { useRef, useState, type DragEvent } from "react";
import { FileCode2, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { uploadPlugin } from "@/api/admin/ai";
import type { PluginUploadResult } from "@/api/admin/ai/type.d";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/admin-ui/dialog";
import { cn } from "@/lib/utils";
import { isRunnerDown, isTooLarge } from "@/utils/admin/errors";
import {
  checkPluginFile,
  describeVersionAdjusted,
  isSameCodeRejection,
  shortSha,
  summarizeUpload,
  PLUGIN_MAX_BYTES,
} from "@/utils/admin/plugin";
import { buildUploadRepairReport, REPAIR_COPY_FAILED } from "@/utils/admin/repair-report";

import { CopyButton } from "@/components/admin-ui/copy-button";
import { Notice } from "@/components/admin-ui/notice";
import { useAliveRef } from "../../use-admin";
import { PLUGIN_AUTHORING_PROMPT } from "./plugin-prompt";

/**
 * 上传插件对话框（仅运维）。
 * - 选文件后先做本地检查（扩展名、大小），不通过不发请求；
 * - 预检不通过也是 HTTP 200：问题精确到字段路径、内联显示，对话框不关闭，用户换文件可再传；
 *   问题旁有“复制修复信息”，把问题整理成一段文本，发给 AI 修好再传；
 * - 通过后切成功态，给“下一步：去渠道与模型”（在模型里选这个协议才会用上它）；
 *   版本号被自动调整时在成功态里内联提示，并提醒模型不会自动切换；
 * - 503 / 50021：提示 runner 不可用，保留已选文件可重试。
 * @param onUploaded 预检通过并登记后（刷新插件清单）
 * @param onNextStep 点“下一步：去渠道与模型”
 */
export function UploadDialog({
  open,
  onClose,
  onUploaded,
  onNextStep,
}: {
  open: boolean;
  onClose: () => void;
  onUploaded: () => void;
  onNextStep: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-xl">
        {/* 不用 open && 包：关闭时内容要留到退出动画播完。弹层收起后会被卸载，
            下次打开重新挂载，上一次的文件与结果自然清掉 */}
        <UploadBody onClose={onClose} onUploaded={onUploaded} onNextStep={onNextStep} />
      </DialogContent>
    </Dialog>
  );
}

function UploadBody({
  onClose,
  onUploaded,
  onNextStep,
}: {
  onClose: () => void;
  onUploaded: () => void;
  onNextStep: () => void;
}) {
  const { t } = useTranslation("admin");
  const aliveRef = useAliveRef();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PluginUploadResult | null>(null);
  const [runnerDown, setRunnerDown] = useState(false);
  const [dragging, setDragging] = useState(false);

  const summary = result ? summarizeUpload(result) : null;
  const accepted = !!result?.accepted;
  const versionNotice = accepted ? describeVersionAdjusted(result?.version_adjusted) : null;
  /** 预检未通过且有问题可发时的修复信息（代码与已有版本完全相同时没有东西可改，不给）；未通过时上传结果里没有版本对象，通常拿不到插件 key，那就不写“插件：”这一行 */
  const repairText =
    summary && !accepted && summary.issues.length > 0 && !isSameCodeRejection(summary.issues)
      ? buildUploadRepairReport({
          issues: summary.issues,
          pluginKey: result?.version?.plugin_key,
        })
      : null;

  const pick = (next: File | null) => {
    setResult(null);
    setRunnerDown(false);
    if (!next) {
      setFile(null);
      setLocalError(null);
      return;
    }
    setFile(next);
    setLocalError(checkPluginFile(next));
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    pick(event.dataTransfer.files?.[0] ?? null);
  };

  const submit = async () => {
    if (!file || localError || busy) return;
    setBusy(true);
    setRunnerDown(false);
    setResult(null);
    try {
      const next = await uploadPlugin(file);
      if (!aliveRef.current) return;
      setResult(next);
      if (next.accepted) onUploaded();
    } catch (error) {
      // 全局 toast 已弹；这里只把可恢复的两类原因翻译成对话框内的就地提示
      if (!aliveRef.current) return;
      if (isRunnerDown(error)) setRunnerDown(true);
      else if (isTooLarge(error)) setLocalError(`文件超过 ${PLUGIN_MAX_BYTES / 1024}KB 上限`);
    } finally {
      if (aliveRef.current) setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("ai.uploadPlugin")}</DialogTitle>
      </DialogHeader>

      {!accepted && (
        <label
          className={cn(
            "flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed p-4 text-center text-sm transition-colors",
            dragging && "border-primary bg-primary/5",
            file && "border-solid",
          )}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <FileCode2 className="text-muted-foreground size-5" />
          {file ? (
            <span>
              已选：<span className="font-mono">{file.name}</span> · {(file.size / 1024).toFixed(1)}
              KB
            </span>
          ) : (
            <span className="text-muted-foreground">
              {t("ai.choosePluginFile", { size: PLUGIN_MAX_BYTES / 1024 })}
            </span>
          )}
          <input
            ref={inputRef}
            type="file"
            accept=".js,text/javascript"
            className="sr-only"
            aria-label={t("ai.choosePluginFileLabel")}
            disabled={busy}
            onChange={(event) => {
              pick(event.target.files?.[0] ?? null);
              // 允许连续两次选同一个文件
              event.target.value = "";
            }}
          />
        </label>
      )}

      {!accepted && <AiPromptHint />}

      {localError && <Notice tone="danger">{localError}</Notice>}

      {busy && (
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs" role="status">
          <Loader2 className="size-3 animate-spin" />
          {t("ai.prechecking")}
        </p>
      )}

      {runnerDown && (
        <Notice tone="danger" title={t("ai.runnerUnavailable")}>
          {t("ai.tryLater")}
        </Notice>
      )}

      {summary && !accepted && (
        <section aria-label={t("ai.precheckResult")} className="flex flex-col gap-2">
          <Notice
            tone="danger"
            title={summary.title}
            action={
              repairText ? (
                <CopyButton
                  variant="outline"
                  text={repairText}
                  label={t("ai.copyRepair")}
                  onError={() => toast.error(REPAIR_COPY_FAILED)}
                />
              ) : undefined
            }
          />
          <ul className="flex max-h-64 flex-col gap-1.5 overflow-y-auto">
            {summary.issues.map((issue, index) => (
              <li
                key={`${issue.path}-${index}`}
                className="bg-destructive/5 flex items-start gap-2 rounded-md px-2.5 py-2"
              >
                <div className="min-w-0 flex-1">
                  <code className="text-destructive text-xs font-semibold break-all">
                    {issue.path || "（整个文件）"}
                  </code>
                  <p className="text-xs break-words">{issue.message}</p>
                </div>
                {issue.path && <CopyButton iconOnly text={issue.path} label={t("ai.copyPath")} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      {accepted && result?.version && (
        <Notice tone="success" title={summary?.title}>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
            <dt className="opacity-70">{t("ai.version")}</dt>
            <dd className="font-mono">{result.version.version}</dd>
            <dt className="opacity-70">sha256</dt>
            <dd className="font-mono" title={result.version.sha256}>
              {shortSha(result.version.sha256)}…
            </dd>
          </dl>
        </Notice>
      )}

      {versionNotice && (
        <Notice tone="warning" title={versionNotice.title}>
          {versionNotice.hint}
        </Notice>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {accepted ? t("shell.done") : t("shell.cancel")}
        </Button>
        {accepted && result?.version ? (
          <Button onClick={onNextStep}>{t("ai.nextToChannels")}</Button>
        ) : (
          <Button disabled={!file || !!localError || busy} onClick={() => void submit()}>
            {busy && <Loader2 className="animate-spin" />}
            {busy ? t("ai.prechecking") : t("ai.upload")}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

/**
 * “让 AI 帮忙写插件”：把插件格式的提示词一键复制，连同目标平台的 API 文档一起发给 AI，即可生成符合契约的插件文件。
 * 提示词默认收起，展开可预览全文。
 */
function AiPromptHint() {
  return (
    <section
      aria-label="用 AI 生成插件"
      className="bg-muted/40 flex flex-col gap-1.5 rounded-lg border p-3 text-xs"
    >
      <div className="flex items-center gap-2">
        <span className="font-medium">用 AI 生成插件</span>
        <CopyButton className="ml-auto" text={PLUGIN_AUTHORING_PROMPT} label="复制提示词" />
      </div>
      <details className="group">
        <summary className="text-muted-foreground hover:text-foreground cursor-pointer select-none">
          预览提示词
        </summary>
        <pre className="bg-background mt-1.5 max-h-56 overflow-auto rounded-md border p-2 font-mono text-xs leading-relaxed whitespace-pre-wrap">
          {PLUGIN_AUTHORING_PROMPT}
        </pre>
      </details>
    </section>
  );
}
