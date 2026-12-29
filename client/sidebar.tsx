import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { useTranslation } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { messages } from "./messages";

/** Top-of-sidebar entry that opens this plugin's usage records and statistics screen. */
export function UsageSidebarItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  const { t } = useTranslation(messages);
  return (
    <SidebarRow
      icon="BarChart3"
      label={t("usage.menu")}
      active={currentScreen?.screenId === "usage"}
      onPress={() => openScreen({ screenId: "usage" })}
    />
  );
}
