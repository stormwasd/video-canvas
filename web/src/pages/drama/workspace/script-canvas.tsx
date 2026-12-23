import { useEffect, useRef } from "react";
import i18n from "i18next";
import { FileText } from "lucide-react";
import {
  useCanvasEditor,
  useCanvasEditorNodes,
  type CanvasEditorCommands,
} from "@/components/canvas-editor/editor-api";
import { useSharedWorkspace } from "@/hooks/use-shared-workspace";
import { boundScriptDocument } from "@/utils/drama/script-document";
import type { CanvasNode } from "@/types";
import type { ScriptDoc } from "@/utils/drama/stages";
import { DramaCanvas, ViewToggle, withNewDrama } from "./assets-area";
import { CanvasTools } from "./assets-overlay";

const newNode = (node: CanvasNode) => withNewDrama(node, null);

function FocusDocument({ doc, ep }: { doc: ScriptDoc | null; ep: number }) {
  const { focusNode } = useCanvasEditor();
  const targetId = useCanvasEditorNodes(
    (nodes) =>
      nodes.find((n) => {
        if (n.type === "group") return false;
        const binding = boundScriptDocument(n.id, n.data);
        return (
          binding?.doc === (doc ?? "episode") &&
          (doc !== null || (binding.episode === ep && !binding.scene))
        );
      })?.id,
  );
  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (!targetId || focused.current === targetId) return;
    const frame = requestAnimationFrame(() => {
      if (focusNode(targetId)) focused.current = targetId;
    });
    return () => cancelAnimationFrame(frame);
  }, [targetId, focusNode]);
  const shared = useSharedWorkspace();
  return <>{!shared && <CanvasTools />}</>;
}

export function ScriptCanvas({
  doc,
  ep,
  onBack,
}: {
  doc: ScriptDoc | null;
  ep: number;
  onBack: () => void;
}) {
  const commands = useRef<CanvasEditorCommands | null>(null);
  return (
    <div className="relative h-full min-w-0 flex-1">
      <DramaCanvas
        overlay={<FocusDocument key={doc ?? ep} doc={doc} ep={ep} />}
        commandsRef={commands}
        onNodeCreate={newNode}
        onFail={onBack}
      />
      <div className="absolute top-3 left-3">
        <ViewToggle
          view="canvas"
          onChange={(view) => {
            if (view === "list") onBack();
          }}
          listLabel={i18n.t("home:marketingPage.dramaScript")}
          listIcon={FileText}
        />
      </div>
    </div>
  );
}
