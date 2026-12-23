import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { CanvasSessionTermination } from "./canvas-session";

type Destination = { to: string; label: string };

export function CanvasSessionEnded({
  termination,
  back,
  reopen,
}: {
  termination: CanvasSessionTermination;
  back: Destination;
  reopen?: Destination;
}) {
  const { t } = useTranslation("editor");
  const { mode, reason } = termination;
  const message =
    reason === "ended"
      ? t("sessionEnded.ended")
      : mode === "collaboration-editor"
        ? t("sessionEnded.lostCollaboration")
        : t("sessionEnded.lostAccess");
  const linkClass = "text-sm underline underline-offset-4";
  return (
    <main
      data-canvas-session-ended={reason}
      className="grid h-svh place-content-center justify-items-center gap-3 px-4 text-center"
    >
      <p role="status">{message}</p>
      {reason === "ended" && reopen && (
        <Link className={linkClass} to={reopen.to}>
          {reopen.label}
        </Link>
      )}
      <Link className={linkClass} to={back.to}>
        {back.label}
      </Link>
    </main>
  );
}
