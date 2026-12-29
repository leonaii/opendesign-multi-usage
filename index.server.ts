import type { PluginServerContext } from "@getpaseo/plugin/server";
import { accountInputSchema } from "./shared/input.js";
import { accountsSettings } from "./shared/settings.js";
import { discoverAccounts, fetchAccountUsage } from "./server/usage.js";
import { registerUsageRecords } from "./server/records.js";

// Paseo polls every five minutes and caches automatic sources for five minutes by default.
// A one-minute source cache lets a reopened Usage view or a manual refresh pick up newer readings
// without adding extra OpenDesign traffic on rapid queries.
const USAGE_CACHE_TTL_MS = 60_000;

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(accountsSettings);
  server.registerUsageSource({
    id: "opendesign-plan",
    label: "OpenDesign",
    icon: "icon.svg",
    input: accountInputSchema,
    cacheTtlMs: USAGE_CACHE_TTL_MS,
    discover: () => discoverAccounts(settings),
    fetch: (input) => fetchAccountUsage(settings, input),
  });
  registerUsageRecords(server, settings);
  return () => {};
}
