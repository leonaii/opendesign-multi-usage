import type { PluginClientContext } from "@getpaseo/plugin/client";
import { AccountsSettingsScreen } from "./client/settings";
import { messages } from "./client/messages";

export default function contribute(client: PluginClientContext) {
  return client.addSettingsScreen({
    id: "accounts",
    title: messages.message("tabs.accounts"),
    icon: "KeyRound",
    Component: AccountsSettingsScreen,
  });
}
