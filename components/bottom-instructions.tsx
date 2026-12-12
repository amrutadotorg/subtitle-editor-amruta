"use client";

import { IconKeyboard } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import ShortcutList from "./shortcut-list";

export default function BottomInstructions() {
  const t = useTranslations();

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 items-start h-full text-foreground px-4 md:px-8 py-4 border-t-2 border-black dark:border-white">
      <div className="text-base md:text-lg text-foreground p-2">
        <p className="">{t("instructions.afterLoading")}</p>
        <ul className="list-disc list-inside my-2">
          <li>{t("instructions.editText")}</li>
          <li>{t("instructions.icons")}</li>
          <li>{t("instructions.dragBorders")}</li>
          <li>{t("instructions.rememberSave")}</li>
        </ul>
      </div>
      <div className="p-2">
        <h2 className="text-base md:text-lg inline-flex items-center text-foreground">
          <IconKeyboard className="mr-2" />
          {t("shortcuts.title")}
        </h2>
        <ShortcutList />
      </div>
    </div>
  );
}
