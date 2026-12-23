import type { CanvasVersion } from "@/utils/canvas/collaboration-version";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CanvasCommentsAdapter } from "@/components/canvas-workbench/canvas-session";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/utils/requests/request";

const accessDenied = (failure: unknown) =>
  failure instanceof ApiError &&
  ([401, 403, 404].includes(failure.status ?? 0) || failure.code === 30018);

/** 评论区的错误：本地提示存 key，渲染时再翻译；接口返回的错误原样显示 */
type CommentError = { key: "loadFailed" | "sendFailed" | "olderFailed" } | { text: string };

type CommentPage = Awaited<ReturnType<CanvasCommentsAdapter["list"]>> & { keepHistory?: true };

function mergeLatestComments(current: CommentPage | undefined, latest: CommentPage): CommentPage {
  if (!current?.keepHistory || !latest.before) return latest;
  const anchor = current.comments.findIndex((note) => note.id === latest.before);
  if (anchor === -1) return latest;
  return {
    ...latest,
    comments: [...latest.comments, ...current.comments.slice(anchor + 1)],
    usernames: { ...current.usernames, ...latest.usernames },
    before: current.before,
    keepHistory: true,
  };
}

export function CanvasCommentThread({
  canvasId,
  nodeId,
  epoch,
  adapter,
}: {
  canvasId: string;
  nodeId: string;
  epoch: CanvasVersion;
  adapter: Omit<CanvasCommentsAdapter, "open">;
}) {
  const { t } = useTranslation("collab");
  const [page, setPage] = useState<CommentPage>();
  const [body, setBody] = useState("");
  const [mentions, setMentions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<CommentError | null>(null);
  const [access, setAccess] = useState(true);
  const [reload, setReload] = useState(0);
  const request = useRef<Parameters<CanvasCommentsAdapter["add"]>[0] | null>(null);
  const threadLife = useRef<AbortController | null>(null);
  const lastCommit = useRef(0);
  const clearAccess = useCallback(() => {
    threadLife.current?.abort();
    setPage(undefined);
    setBody("");
    setMentions([]);
    request.current = null;
    setAccess(false);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    threadLife.current = controller;
    let loading = false;
    const load = () => {
      if (loading || controller.signal.aborted) return;
      loading = true;
      const commit = lastCommit.current;
      void adapter
        .list(nodeId, undefined, controller.signal)
        .then((next) => {
          if (!controller.signal.aborted && commit === lastCommit.current)
            setPage((current) => mergeLatestComments(current, next));
        })
        .catch((failure: unknown) => {
          if (controller.signal.aborted) return;
          if (accessDenied(failure)) clearAccess();
          else setError({ key: "loadFailed" });
        })
        .finally(() => {
          loading = false;
        });
    };
    load();
    const loadWhenVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    const timer = setInterval(loadWhenVisible, 5000);
    document.addEventListener("visibilitychange", loadWhenVisible);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", loadWhenVisible);
    };
  }, [adapter, canvasId, nodeId, epoch, reload, clearAccess]);

  const send = async () => {
    if (busy || !body.trim() || !access) return;
    const signal = threadLife.current?.signal;
    if (!signal || signal.aborted) return;
    request.current ??= { nodeId, opId: crypto.randomUUID(), body: body.trim(), mentions };
    setBusy(true);
    setError(null);
    try {
      const result = await adapter.add(request.current, signal);
      if (signal.aborted) return;
      lastCommit.current++;
      setPage((current) =>
        current
          ? {
              ...current,
              comments: [result, ...current.comments.filter((note) => note.id !== result.id)],
            }
          : { comments: [result], members: [] },
      );
      request.current = null;
      setBody("");
      setMentions([]);
    } catch (failure) {
      if (signal.aborted) return;
      if (accessDenied(failure)) clearAccess();
      else setError(failure instanceof Error ? { text: failure.message } : { key: "sendFailed" });
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };

  const loadOlder = async () => {
    const cursor = page?.before;
    const signal = threadLife.current?.signal;
    if (!cursor || loadingOlder || !signal || signal.aborted) return;
    setLoadingOlder(true);
    setPage((current) =>
      current?.before === cursor ? { ...current, keepHistory: true } : current,
    );
    try {
      const result = await adapter.list(nodeId, cursor, signal);
      if (signal.aborted) return;
      setPage((current) => {
        if (current?.before !== cursor) return current;
        const shown = new Set(current.comments.map((note) => note.id));
        return {
          ...current,
          comments: [...current.comments, ...result.comments.filter((note) => !shown.has(note.id))],
          usernames: { ...result.usernames, ...current.usernames },
          before: result.before,
        };
      });
    } catch (failure) {
      if (signal.aborted) return;
      if (accessDenied(failure)) clearAccess();
      else setError({ key: "olderFailed" });
    } finally {
      if (!signal.aborted) setLoadingOlder(false);
    }
  };

  if (!access) return <p role="status">{t("comments.noAccess")}</p>;
  const notes = page?.comments ?? [];
  const mentionable = (page?.members ?? []).flatMap((id) => {
    const username = page?.usernames?.[id];
    return username ? [{ id, username }] : [];
  });
  return (
    <div className="grid gap-3">
      <div className="max-h-64 space-y-2 overflow-y-auto" aria-label={t("comments.listLabel")}>
        {notes.map((note) => {
          const mentionNames = (note.mentions ?? [])
            .map((id) => page?.usernames?.[id])
            .filter(Boolean);
          return (
            <article
              key={note.id}
              className="border-border/70 grid gap-1 rounded-lg border p-3 text-sm"
            >
              <span className="text-muted-foreground text-xs">
                {page?.usernames?.[note.authorId] ||
                  note.authorUsername ||
                  t("comments.accountUnavailable")}
              </span>
              <p className="break-words whitespace-pre-wrap">{note.body}</p>
              {!!mentionNames.length && (
                <p className="text-muted-foreground text-xs">
                  {mentionNames.map((username) => `@${username}`).join(" · ")}
                </p>
              )}
            </article>
          );
        })}
        {!notes.length && (
          <p className="text-muted-foreground text-sm">
            {page ? t("comments.empty") : t("comments.loading")}
          </p>
        )}
      </div>
      {page?.before && (
        <Button size="sm" variant="ghost" disabled={loadingOlder} onClick={() => void loadOlder()}>
          {t("comments.loadOlder")}
        </Button>
      )}
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Textarea
          aria-label={t("comments.bodyLabel")}
          placeholder={t("comments.placeholder")}
          value={body}
          maxLength={2000}
          disabled={busy}
          onChange={(event) => {
            request.current = null;
            setBody(event.target.value);
          }}
        />
        <div className="flex flex-wrap gap-1" aria-label={t("comments.mentionable")}>
          {mentionable.map(({ id, username }) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={mentions.includes(id) ? "secondary" : "ghost"}
              aria-label={t("comments.mention", { username })}
              aria-pressed={mentions.includes(id)}
              disabled={busy || (mentions.length >= 10 && !mentions.includes(id))}
              onClick={() => {
                request.current = null;
                setMentions((current) =>
                  current.includes(id)
                    ? current.filter((member) => member !== id)
                    : [...current, id],
                );
              }}
            >
              @{username}
            </Button>
          ))}
        </div>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {"key" in error ? t(`comments.${error.key}`) : error.text}
          </p>
        )}
        <div className="flex justify-end gap-2">
          {error && !page && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setError(null);
                setReload((value) => value + 1);
              }}
            >
              {t("comments.retry")}
            </Button>
          )}
          <Button type="submit" disabled={busy || !body.trim()}>
            {busy ? t("comments.sending") : t("comments.send")}
          </Button>
        </div>
      </form>
    </div>
  );
}
