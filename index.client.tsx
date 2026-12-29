import type { PluginClientContext, PluginScreenProps } from "@getpaseo/plugin/client";
import { AccountsSettingsScreen } from "./client/settings";
import { UsageSidebarItem } from "./client/sidebar";
import { UsageScreen } from "./client/usage-screen";
import { messages } from "./client/messages";

export default function contribute(client: PluginClientContext) {
  const UsageScreenWithClient = (props: PluginScreenProps) => (
    <UsageScreen {...props} client={client} />
  );
  const cleanups = [
    client.addSettingsScreen({
      id: "accounts",
      title: messages.message("tabs.accounts"),
      icon: "KeyRound",
      Component: AccountsSettingsScreen,
    }),
    client.addScreen({
      id: "usage",
      title: messages.message("usage.title"),
      Component: UsageScreenWithClient,
    }),
    client.addSidebarHeaderItem({
      id: "usage",
      title: messages.message("usage.menu"),
      Component: UsageSidebarItem,
    }),
    client.addCommandCenterItem({
      id: "open-usage",
      title: messages.message("usage.title"),
      icon: "BarChart3",
      keywords: ["OpenDesign", "usage", "用量"],
      context: "global",
      onSelect({ openScreen }) {
        openScreen({ screenId: "usage" });
      },
    }),
  ];
  return () => {
    for (const cleanup of cleanups) cleanup();
  };
}
