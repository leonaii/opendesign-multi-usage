import { createHash } from "node:crypto";
import { z } from "zod";
import type { PluginSettings } from "@getpaseo/plugin/server";
import {
  balanceToneFromRemaining,
  hashAccountKey,
  toneFromUsedPct,
  unavailable,
  usedPctOf,
  windowFromReportedDuration,
  type UsageAccount,
  type UsageBalance,
  type UsageDetail,
  type UsageReport,
  type UsageWindow,
} from "@getpaseo/plugin/server/usage";
import { accountInputSchema, type AccountInput } from "../shared/input.js";
import {
  accountsSettings,
  normalizeCookie,
  type AccountsSettings,
} from "../shared/settings.js";
import { getJson } from "./http.js";

export type SettingsHandle = PluginSettings<typeof accountsSettings.schema>;

const API_BASE = "https://amr-api.open-design.ai/api";
const WEB_ORIGIN = "https://open-design.ai";

const MAX_CREDIT_VALUE = 1e15;
const MAX_WALLET_VALUE = 1e9;
const MAX_TEXT_LENGTH = 200;

const creditValueSchema = z.union([
  z.string().trim().max(32).regex(/^\d+$/),
  z.number().finite().nonnegative().max(MAX_CREDIT_VALUE),
]);

const planWindowSchema = z.object({
  durationSeconds: z.number().int().positive().max(31_536_000).nullable().optional(),
  resetMode: z.enum(["activity_triggered", "anchored_recurring"]).nullable().optional(),
  usedCredits: creditValueSchema,
  limitCredits: creditValueSchema,
  remainingCredits: creditValueSchema.nullable().optional(),
  windowStart: z.string().max(64).nullable().optional(),
  resetsAt: z.string().max(64).nullable().optional(),
});

const codingPlanUsageSchema = z.object({
  eligible: z.boolean().nullable().optional(),
  tier: z.string().max(64).nullable().optional(),
  generatedAt: z.string().max(64).nullable().optional(),
  windows: z.array(planWindowSchema).max(32).nullable().optional(),
});

const walletBalanceSchema = z.object({
  balanceUsd: z.union([
    z.string().trim().max(64).regex(/^-?\d+(?:\.\d+)?$/),
    z.number().finite(),
  ]),
});

const workspaceSchema = z.object({
  workspaceId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  workspaceName: z.string().max(MAX_TEXT_LENGTH).optional(),
  workspaceType: z.string().max(64).optional(),
});

type CodingPlanUsage = z.infer<typeof codingPlanUsageSchema>;

type PlanOutcome =
  | { kind: "rejected"; status: number }
  | { kind: "data"; data: CodingPlanUsage };

async function readValues(settings: SettingsHandle): Promise<AccountsSettings> {
  const state = await settings.read();
  if (state.status !== "ready")
    throw new Error(`OpenDesign session settings are invalid: ${state.error}`);
  return state.values;
}

function cookieFingerprint(cookie: string): string {
  return createHash("sha256").update(cookie).digest("hex").slice(0, 12);
}

/**
 * Every configured OpenDesign console session is its own usage account, in configuration order,
 * with exact duplicate Cookies kept once.
 */
export async function discoverAccounts(settings: SettingsHandle): Promise<UsageAccount[]> {
  const values = await readValues(settings);
  const usedLabels = new Set<string>();
  const seenCookies = new Set<string>();
  const accounts: UsageAccount[] = [];
  for (const account of values.accounts) {
    const cookie = normalizeCookie(account.cookie);
    if (seenCookies.has(cookie)) continue;
    seenCookies.add(cookie);
    accounts.push({
      key: hashAccountKey(`opendesign-multi-usage\0${account.id}`),
      label: uniqueLabel(account.label || `OpenDesign ${accounts.length + 1}`, usedLabels),
      harness: "OpenDesign",
      input: { accountId: account.id, fingerprint: cookieFingerprint(cookie) },
    });
  }
  return accounts;
}

function uniqueLabel(base: string, used: Set<string>): string {
  let label = base;
  let suffix = 2;
  while (used.has(label.toLowerCase())) label = `${base} ${suffix++}`;
  used.add(label.toLowerCase());
  return label;
}

export async function fetchAccountUsage(
  settings: SettingsHandle,
  input: unknown,
  fetchApi: typeof fetch = fetch,
): Promise<UsageReport> {
  const parsed: AccountInput = accountInputSchema.parse(input);
  const values = await readValues(settings);
  const account = values.accounts.find((candidate) => candidate.id === parsed.accountId);
  if (!account) throw new Error("OpenDesign account no longer exists");
  return readAccount(normalizeCookie(account.cookie), fetchApi);
}

function headersFor(cookie: string, workspaceId?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    Cookie: cookie,
    Origin: WEB_ORIGIN,
  };
  if (workspaceId) headers["x-vela-workspace-id"] = workspaceId;
  return headers;
}

function rejected(status: number): UsageReport {
  return unavailable({ kind: "rejected", status });
}

function toIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function creditNumber(value: string | number): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.min(parsed, MAX_CREDIT_VALUE);
}

function cleanTier(tier: string | null | undefined): string | null {
  const value = tier?.trim();
  if (!value) return null;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

async function readPlan(
  fetchApi: typeof fetch,
  url: string,
  cookie: string,
  workspaceId: string,
): Promise<PlanOutcome> {
  const call = await getJson(fetchApi, url, headersFor(cookie, workspaceId), 10_000);
  if ("failure" in call) throw new Error("OpenDesign coding plan usage request failed");
  const response = call.response;
  if (response.status === 401 || response.status === 403) {
    return { kind: "rejected", status: response.status };
  }
  if (!response.ok) {
    throw new Error(`OpenDesign coding plan usage API returned ${response.status}`);
  }
  const parsed = codingPlanUsageSchema.safeParse(call.body);
  if (!parsed.success) throw new Error("OpenDesign coding plan usage response is invalid");
  return { kind: "data", data: parsed.data };
}

/** Wallet balance is supplemental: a failure or an unexpected shape just hides the balance row. */
async function readWallet(
  fetchApi: typeof fetch,
  url: string,
  cookie: string,
  workspaceId: string,
): Promise<number | null> {
  try {
    const call = await getJson(fetchApi, url, headersFor(cookie, workspaceId), 10_000);
    if ("failure" in call) return null;
    const response = call.response;
    if (response.status === 401 || response.status === 403) {
      return null;
    }
    if (!response.ok) return null;
    const parsed = walletBalanceSchema.safeParse(call.body);
    if (!parsed.success) return null;
    const value = parsed.data.balanceUsd;
    const numeric = typeof value === "number" ? value : Number(value);
    return Number.isFinite(numeric) && Math.abs(numeric) <= MAX_WALLET_VALUE ? numeric : null;
  } catch {
    return null;
  }
}

async function readAccount(cookie: string, fetchApi: typeof fetch): Promise<UsageReport> {
  const workspaceCall = await getJson(
    fetchApi,
    `${API_BASE}/v1/workspaces/current`,
    headersFor(cookie),
    8_000,
  );
  if ("failure" in workspaceCall) throw new Error("OpenDesign workspace request failed");
  const workspaceResponse = workspaceCall.response;
  if (workspaceResponse.status === 401 || workspaceResponse.status === 403) {
    return rejected(workspaceResponse.status);
  }
  if (!workspaceResponse.ok) {
    throw new Error(`OpenDesign workspace API returned ${workspaceResponse.status}`);
  }
  const workspaceParsed = workspaceSchema.safeParse(workspaceCall.body);
  if (!workspaceParsed.success) throw new Error("OpenDesign workspace response is invalid");
  const workspace = workspaceParsed.data;
  if (workspace.workspaceType && workspace.workspaceType !== "personal") {
    return unavailable({
      kind: "no_quota",
      detail: "OpenDesign Design Plan usage is only available in a personal workspace",
    });
  }

  const base = `${API_BASE}/v1/workspaces/${encodeURIComponent(workspace.workspaceId)}`;
  const [plan, walletBalance] = await Promise.all([
    readPlan(fetchApi, `${base}/billing/coding-plan-usage`, cookie, workspace.workspaceId),
    readWallet(fetchApi, `${base}/wallet/balance`, cookie, workspace.workspaceId),
  ]);
  if (plan.kind === "rejected") return rejected(plan.status);

  const data = plan.data;
  const activePlan = data.eligible !== false;
  const windows: UsageWindow[] = [];
  const details: UsageDetail[] = [];
  const seenIds = new Map<string, number>();
  if (activePlan) {
    for (const item of data.windows ?? []) {
      const used = creditNumber(item.usedCredits);
      const limit = creditNumber(item.limitCredits);
      if (used === null || limit === null || limit <= 0) continue;
      const pct = usedPctOf(used, limit) ?? 0;
      const window = windowFromReportedDuration({
        durationSeconds: item.durationSeconds ?? null,
        unknown: { id: "plan", label: "Plan window", shortLabel: "plan" },
        utilizationPct: pct,
        resetsAt: toIso(item.resetsAt),
        tone: toneFromUsedPct(pct),
      });
      const occurrence = seenIds.get(window.id) ?? 0;
      seenIds.set(window.id, occurrence + 1);
      const unique =
        occurrence === 0
          ? window
          : { ...window, id: `${window.id}-${occurrence + 1}`, label: `${window.label} ${occurrence + 1}` };
      windows.push(unique);
      details.push({
        id: `${unique.id}-credits`,
        label: `${window.label} credits`,
        value: `${used} / ${limit}`,
      });
    }
  }

  const balances: UsageBalance[] = [];
  if (walletBalance !== null) {
    balances.push({
      id: "wallet",
      label: "Wallet balance",
      shortLabel: "wallet",
      remaining: walletBalance,
      unit: "usd",
      tone: balanceToneFromRemaining(walletBalance),
    });
  }

  if (!windows.length && !balances.length) {
    return unavailable({
      kind: "no_quota",
      detail: activePlan
        ? "OpenDesign returned no Design Plan windows or wallet balance"
        : "No active OpenDesign Design Plan",
    });
  }

  const planLabel = activePlan ? cleanTier(data.tier) : null;
  const observedAt = toIso(data.generatedAt);
  return {
    status: "available",
    ...(planLabel ? { planLabel } : {}),
    ...(observedAt ? { observedAt } : {}),
    windows,
    ...(balances.length ? { balances } : {}),
    ...(details.length ? { details } : {}),
  };
}
