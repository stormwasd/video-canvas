import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ChromeButton } from "@/components/canvas/chrome/chrome";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { MAX_SHARED_REFRESH_SECONDS } from "@/utils/canvas/shared-refresh";

export function SharedRefreshControl({
  enabled,
  seconds,
  onEnabledChange,
  onIntervalChange,
  onRefresh,
  live,
  onLiveChange,
}: {
  enabled: boolean;
  seconds: number;
  onEnabledChange: (enabled: boolean) => void;
  onIntervalChange: (seconds: number) => void;
  onRefresh: () => void;
  live?: boolean;
  onLiveChange?: (enabled: boolean) => void;
}) {
  const { t } = useTranslation("editor");
  const group = useId();
  const [draftSeconds, setDraftSeconds] = useState(seconds);

  return (
    <div className="flex shrink-0 items-center">
      <ChromeButton className="rounded-r-sm" onClick={onRefresh}>
        {t("refresh.refresh")}
      </ChromeButton>
      <Popover>
        <PopoverTrigger
          render={
            <ChromeButton
              aria-label={t("refresh.settingsLabel")}
              title={
                live
                  ? t("refresh.live")
                  : enabled
                    ? t("refresh.autoEvery", { count: seconds })
                    : t("refresh.off")
              }
              className="rounded-l-sm data-popup-open:bg-chrome-hover"
            >
              <ChevronDown />
            </ChromeButton>
          }
        />
        <PopoverContent align="end" sideOffset={10} className="w-56 gap-3 rounded-xl p-3">
          <PopoverTitle>{t("refresh.settings")}</PopoverTitle>
          <fieldset className="grid gap-1">
            <legend className="sr-only">{t("refresh.mode")}</legend>
            <label className="hover:bg-chrome-hover flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2">
              <input
                type="radio"
                name={group}
                value="disabled"
                checked={!enabled && !live}
                onChange={() => {
                  setDraftSeconds(seconds);
                  onEnabledChange(false);
                }}
                className="accent-primary"
              />
              {t("refresh.off")}
            </label>
            <label className="hover:bg-chrome-hover flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2">
              <input
                type="radio"
                name={group}
                value="automatic"
                checked={enabled && !live}
                onChange={() => onEnabledChange(true)}
                className="accent-primary"
              />
              {t("refresh.auto")}
            </label>
            {onLiveChange && (
              <label className="hover:bg-chrome-hover flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2">
                <input
                  type="radio"
                  name={group}
                  value="live"
                  checked={!!live}
                  onChange={() => onLiveChange(true)}
                  className="accent-primary"
                />
                {t("refresh.live")}
              </label>
            )}
          </fieldset>
          {enabled && !live && (
            <label className="flex items-center gap-3 px-2 py-1">
              <span className="sr-only">{t("refresh.interval")}</span>
              <Slider
                min={1}
                max={MAX_SHARED_REFRESH_SECONDS}
                value={[draftSeconds]}
                onValueChange={(value) =>
                  setDraftSeconds(typeof value === "number" ? value : value[0])
                }
                onValueCommitted={(value) =>
                  onIntervalChange(typeof value === "number" ? value : value[0])
                }
              />
              <span
                aria-hidden="true"
                className="text-muted-foreground w-11 shrink-0 text-right tabular-nums"
              >
                {t("refresh.seconds", { count: draftSeconds })}
              </span>
            </label>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
