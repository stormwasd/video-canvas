import { useTranslation } from "react-i18next";
import { useReactFlow } from "@xyflow/react";
import { CalendarRange } from "lucide-react";

import { ChromeButton } from "@/components/canvas/chrome/chrome";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { CanvasNode, NodeCharacter } from "@/types";

export function CharacterEpisodeUsage({ id, character }: { id: string; character: NodeCharacter }) {
  const { t } = useTranslation("canvas");
  const { updateNodeData } = useReactFlow<CanvasNode>();
  const episodes = character.episodeUsage;
  if (!episodes?.available.length) return null;

  const toggle = (episode: number) =>
    updateNodeData(id, (node) => {
      const current = node.data.character;
      const usage = current?.episodeUsage;
      if (!current || !usage?.available.includes(episode)) return {};
      const selected = usage.selected.includes(episode)
        ? usage.selected.filter((value) => value !== episode)
        : [...usage.selected, episode].sort((left, right) => left - right);
      return { character: { ...current, episodeUsage: { ...usage, selected } } };
    });

  const source = !episodes.source
    ? t("characterUi.notRecorded")
    : episodes.source.length
      ? t("characterUi.episodeRange", {
          episodes: episodes.source.join(t("characterUi.listSeparator")),
        })
      : t("characterUi.allEpisodes");
  return (
    <Popover>
      <PopoverTrigger
        render={
          <ChromeButton aria-label={t("characterUi.episodes")} title={t("characterUi.episodes")} />
        }
      >
        <CalendarRange />
        <span className="hidden sm:inline">{t("characterUi.episodes")}</span>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        collisionAvoidance={{ side: "flip", align: "shift" }}
        className="nodrag nowheel max-h-(--available-height) w-64 overflow-auto"
      >
        <p className="text-muted-foreground text-sm break-words">
          {t("characterUi.episodeSource", { source })}
        </p>
        <fieldset className="min-w-0 space-y-2">
          <legend className="mb-2 text-sm font-medium">{t("characterUi.canvasEpisodes")}</legend>
          {episodes.available.map((episode) => (
            <label key={episode} className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={episodes.selected.includes(episode)}
                onChange={() => toggle(episode)}
              />
              {t("characterUi.episodeRange", { episodes: episode })}
            </label>
          ))}
        </fieldset>
      </PopoverContent>
    </Popover>
  );
}
