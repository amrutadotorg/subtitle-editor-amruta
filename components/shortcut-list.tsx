"use client";

import { useIsApplePlatform } from "@/hooks/use-is-apple-platform";
import { useTranslations } from "next-intl";

/**
 * The complete shortcut reference. Shared by the pre-media instructions panel
 * and the settings dialog so the two can never drift apart.
 */
export default function ShortcutList() {
  const t = useTranslations();
  const isApple = useIsApplePlatform();
  const mod = isApple ? "⌘" : "ctrl";
  const alt = isApple ? "⌥" : "alt";

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <h4 className="text-sm font-semibold text-muted-foreground">
          {t("shortcuts.playbackGroup")}
        </h4>
        <ul className="list-disc list-inside px-2">
          <li>
            <kbd>space</kbd> {t("shortcuts.space")} <kbd>shift</kbd> +{" "}
            <kbd>space</kbd> {t("shortcuts.shiftSpace")}
          </li>
          <li>
            <kbd>↑</kbd> {t("shortcuts.arrows")} <kbd>↓</kbd>{" "}
            {t("shortcuts.arrowsAction")}
          </li>
          <li>
            <kbd>{mod}</kbd> + <kbd>j</kbd> {t("shortcuts.jumpBack")}{" "}
            <kbd>{mod}</kbd> + <kbd>l</kbd> {t("shortcuts.jumpForward")}
          </li>
          <li>
            <kbd>{alt}</kbd> + <kbd>1</kbd>–<kbd>4</kbd>{" "}
            {t("shortcuts.switchTrack")}
          </li>
        </ul>
      </div>

      <div className="space-y-1">
        <h4 className="text-sm font-semibold text-muted-foreground">
          {t("shortcuts.editingGroup")}
        </h4>
        <ul className="list-disc list-inside px-2">
          <li>
            <kbd>tab</kbd> / <kbd>enter</kbd> {t("shortcuts.tab")}
          </li>
          <li>
            <kbd>shift</kbd> + <kbd>enter</kbd> {t("shortcuts.insertNewline")}
          </li>
          <li>
            <kbd>{alt}</kbd> + <kbd>enter</kbd> {t("shortcuts.splitSubtitle")}
          </li>
          <li>
            <kbd>{mod}</kbd> + <kbd>enter</kbd> {t("shortcuts.addSubtitle")}
            <br />
            <kbd>shift</kbd> + click <kbd>+</kbd> {t("shortcuts.shiftAdd")}
          </li>
          <li>
            <kbd>shift</kbd> + <kbd>backspace</kbd>{" "}
            {t("shortcuts.mergeSubtitle")}
          </li>
          <li>
            <kbd>[</kbd> {t("shortcuts.setStart")}
          </li>
          <li>
            <kbd>]</kbd> {t("shortcuts.trimEnd")}
          </li>
          <li>
            <kbd>delete</kbd> {t("shortcuts.deleteSubtitle")}
          </li>
          <li>
            <kbd>{mod}</kbd> + <kbd>z</kbd> {t("shortcuts.undoRedo")}{" "}
            <kbd>{mod}</kbd> + <kbd>shift</kbd> + <kbd>z</kbd>{" "}
            {t("shortcuts.undoRedoAction")}
          </li>
        </ul>
      </div>
    </div>
  );
}
