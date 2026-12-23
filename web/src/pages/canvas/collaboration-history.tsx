import type { CanvasVersion } from "@/utils/canvas/collaboration-version";

import i18n from "i18next";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Crosshair, History, LoaderCircle, RefreshCw } from "lucide-react";

import type { CanvasHistoryEntry } from "@/api/canvas/collaboration";
import type { CanvasHistoryAdapter } from "@/components/canvas-workbench/canvas-session";
import type { CanvasDetailDto } from "@/api/canvas/type";
import { SharedCanvasScene } from "@/components/canvas-editor/shared-scene";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { useLocale } from "@/i18n/use-locale";

/** 在渲染时调用：按当前界面语言描述一次保存改了什么 */
function describeActivity(targets: CanvasHistoryEntry["targets"]) {
  const first = targets[0];
  if (!first) return i18n.t("collab:history.savedCanvas");
  if (targets.every(({ action, kind }) => action === first.action && kind === first.kind)) {
    return i18n.t(`collab:history.batch.${first.action}.${first.kind}`, { count: targets.length });
  }
  return i18n.t("collab:history.editedItems", { count: targets.length });
}

function groupActivityByDate(locale: Locale, rows: CanvasHistoryEntry[] = []) {
  const days = new Map<string, CanvasHistoryEntry[]>();
  for (const entry of rows) {
    const date = new Date(entry.createdAt);
    const label = Number.isNaN(date.getTime())
      ? i18n.t("collab:history.unknownDate")
      : formatDate(date, locale, { dateStyle: "long" });
    const entries = days.get(label);
    if (entries) entries.push(entry);
    else days.set(label, [entry]);
  }
  return [...days];
}

export function CanvasVersionHistory({
  canvasId,
  epoch,
  locate,
  openCopy,
  adapter,
}: {
  canvasId: string;
  epoch: CanvasVersion;
  locate: (id: string) => boolean;
  openCopy?: (id: string) => void;
  adapter: Omit<CanvasHistoryAdapter, "open">;
}) {
  const { t } = useTranslation("collab");
  const { locale } = useLocale();
  const [rows, setRows] = useState<CanvasHistoryEntry[]>();
  const [before, setBefore] = useState<CanvasVersion>();
  const [busy, setBusy] = useState(false);
  /** 存错误文案的 key，渲染时再翻译；空串表示没有错误 */
  const [error, setError] = useState<
    "" | "loadFailed" | "olderFailed" | "previewFailed" | "copyFailed" | "notOnCanvas"
  >("");
  const [reload, setReload] = useState(0);
  const [snapshot, setSnapshot] = useState<CanvasDetailDto>();
  const [confirmCopy, setConfirmCopy] = useState(false);
  const [copies, setCopies] = useState<Record<string, string>>({});
  const copyOps = useRef(new Map<CanvasVersion, string>());
  const session = useRef<AbortSignal | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    session.current = controller.signal;
    void adapter.list(undefined, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        setRows(page.entries);
        setBefore(page.before);
      },
      () => {
        if (controller.signal.aborted) return;
        setRows(undefined);
        setBefore(undefined);
        setError("loadFailed");
      },
    );
    return () => controller.abort();
  }, [adapter, canvasId, epoch, reload]);

  const next = async () => {
    if (!before || busy) return;
    const signal = session.current;
    setBusy(true);
    setError("");
    try {
      const page = await adapter.list(before, signal ?? undefined);
      if (signal?.aborted) return;
      setRows((current) => [...(current ?? []), ...page.entries]);
      setBefore(page.before);
    } catch {
      if (!signal?.aborted) setError("olderFailed");
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  };

  const preview = async (revision: CanvasVersion) => {
    const signal = session.current;
    if (!signal || signal.aborted || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await adapter.snapshot(revision, signal);
      if (!signal.aborted) setSnapshot(result);
    } catch {
      if (!signal.aborted) setError("previewFailed");
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };

  const copy = async (revision: CanvasVersion) => {
    const signal = session.current;
    if (!signal || signal.aborted || busy) return;
    const opId = copyOps.current.get(revision) ?? crypto.randomUUID();
    copyOps.current.set(revision, opId);
    setBusy(true);
    setError("");
    try {
      const result = await adapter.copy(revision, opId, signal);
      if (signal.aborted) return;
      setCopies((current) => ({ ...current, [revision]: String(result.id) }));
      setConfirmCopy(false);
    } catch {
      if (!signal.aborted) setError("copyFailed");
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };

  if (snapshot && openCopy) {
    const copyId = copies[snapshot.version];
    return (
      <div className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain px-6 py-4 [scrollbar-width:thin]">
        <h3 className="text-sm font-medium">
          {t("history.previewHeading", { revision: snapshot.version })}
        </h3>
        <div className="border-border relative h-[min(44svh,440px)] overflow-hidden rounded-xl border">
          <SharedCanvasScene graph={snapshot.graph} embedded overlay={() => null} />
        </div>
        {confirmCopy && <p className="text-sm">{t("history.copyNotice")}</p>}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {t(`history.${error}`)}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setSnapshot(undefined);
              setConfirmCopy(false);
              setError("");
            }}
          >
            {t("history.backToList")}
          </Button>
          {copyId ? (
            <Button onClick={() => openCopy(copyId)}>{t("history.openCopy")}</Button>
          ) : confirmCopy ? (
            <Button disabled={busy} onClick={() => void copy(snapshot.version)}>
              {t("history.confirmCopy")}
            </Button>
          ) : (
            <Button onClick={() => setConfirmCopy(true)}>{t("history.saveCopy")}</Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-col">
      <div
        className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-5 py-4 [scrollbar-width:thin] sm:px-6"
        aria-label={t("history.listLabel")}
      >
        {groupActivityByDate(locale, rows).map(([day, entries]) => (
          <section key={day}>
            <h3 className="text-muted-foreground mb-2 text-xs font-medium">{day}</h3>
            <ul className="ml-1">
              {entries.map((entry) => (
                <VersionActivityRow
                  key={entry.revision}
                  entry={entry}
                  busy={busy}
                  onLocate={(id) => setError(locate(id) ? "" : "notOnCanvas")}
                  onPreview={openCopy ? (revision) => void preview(revision) : undefined}
                />
              ))}
            </ul>
          </section>
        ))}
        {!rows?.length && !error && (
          <div
            role="status"
            className="text-muted-foreground grid min-h-32 place-content-center justify-items-center gap-2 text-sm"
          >
            {rows ? (
              <History aria-hidden="true" className="size-5" />
            ) : (
              <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />
            )}
            <p>{rows ? t("history.empty") : t("history.loading")}</p>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-destructive px-6 py-2 text-sm">
          {t(`history.${error}`)}
        </p>
      )}
      <div className="border-chrome-border flex shrink-0 flex-wrap justify-end gap-2 border-t px-5 py-3 sm:px-6">
        <Button
          variant="ghost"
          className="rounded-full"
          disabled={busy}
          onClick={() => {
            setError("");
            setRows(undefined);
            setBefore(undefined);
            setReload((value) => value + 1);
          }}
        >
          <RefreshCw />
          {t("history.refresh")}
        </Button>
        {before !== undefined && (
          <Button
            variant="outline"
            className="rounded-full"
            disabled={busy}
            onClick={() => void next()}
          >
            {t("history.loadOlder")}
          </Button>
        )}
      </div>
    </div>
  );
}

function VersionActivityRow({
  entry,
  onLocate,
  onPreview,
  busy,
}: {
  entry: CanvasHistoryEntry;
  onLocate: (id: string) => void;
  onPreview?: (revision: CanvasVersion) => void;
  busy: boolean;
}) {
  const { t } = useTranslation("collab");
  const { locale } = useLocale();
  const date = new Date(entry.createdAt);
  const author =
    entry.authorUsername?.trim() ||
    (entry.authorId ? t("history.accountUnavailable") : t("history.system"));
  return (
    <li className="before:bg-chrome-border relative pl-4 before:absolute before:inset-y-0 before:left-0 before:w-px last:before:bottom-auto last:before:h-5">
      <span
        aria-hidden="true"
        className="bg-muted-foreground absolute top-5 -left-1 size-[7px] rounded-full"
      />
      <details className="group rounded-xl open:bg-chrome-hover">
        <summary className="hover:bg-chrome-hover focus-visible:ring-ring/60 flex min-h-12 cursor-pointer list-none items-start gap-2 rounded-xl px-3 py-2 focus-visible:ring-2 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="text-sm leading-5 font-medium">{describeActivity(entry.targets)}</span>
            <span className="text-muted-foreground flex flex-wrap items-baseline gap-x-2 text-xs">
              <span className="max-w-full wrap-anywhere">{author}</span>
              <span className="whitespace-nowrap">
                {t("history.revision", { revision: entry.revision })}
              </span>
              {!Number.isNaN(date.getTime()) && (
                <time className="whitespace-nowrap tabular-nums" dateTime={entry.createdAt}>
                  {formatDate(date, locale, { timeStyle: "medium" })}
                </time>
              )}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className="text-muted-foreground mt-0.5 size-4 shrink-0 group-open:rotate-180"
          />
        </summary>
        <div className="border-chrome-border mx-3 border-t py-1.5">
          {entry.targets.length > 0 ? (
            <ul className="divide-chrome-border divide-y">
              {entry.targets.map(({ id, kind, action }) => (
                <li
                  key={`${kind}:${id}`}
                  className="flex min-h-10 items-center justify-between gap-2 text-xs"
                >
                  <span className="grid min-w-0 gap-0.5 py-1">
                    <span>
                      {t("history.targetChange", {
                        action: t(`history.actions.${action}`),
                        target: t(`history.targets.${kind}`),
                      })}
                    </span>
                    <span className="text-muted-foreground wrap-anywhere">{id}</span>
                  </span>
                  {kind !== "edge" && action !== "delete" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="rounded-full"
                      aria-label={t("history.locateTarget", {
                        target: t(`history.targets.${kind}`),
                        id,
                      })}
                      onClick={() => onLocate(id)}
                    >
                      <Crosshair />
                      {t("history.locate")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground py-2 text-xs">{t("history.noChanges")}</p>
          )}
          {onPreview && (
            <div className="flex justify-end py-1">
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                disabled={busy}
                onClick={() => onPreview(entry.revision)}
              >
                {t("history.preview")}
              </Button>
            </div>
          )}
        </div>
      </details>
    </li>
  );
}
