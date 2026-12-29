import { createHash } from "node:crypto";
import { z } from "zod";
import type { PluginServerContext, PluginSettings } from "@getpaseo/plugin/server";
import {
  usageAccountsRpc,
  usageRecordsInputSchema,
  usageRecordsRpc,
  type UsageAccountOption,
  type UsageAccountsOutput,
  type UsageDay,
  type UsageEntry,
  type UsageMetric,
  type UsageModelMetric,
  type UsageRange,
  type UsageRecordsErrorCode,
  type UsageRecordsOutput,
  type UsageSummary,
} from "../shared/records.js";
import { accountsSettings, normalizeCookie } from "../shared/settings.js";
import { getJson } from "./http.js";

export type RecordsSettingsHandle = PluginSettings<typeof accountsSettings.schema>;

const API_BASE = "https://amr-api.open-design.ai/api";
const WEB_ORIGIN = "https://open-design.ai";

// The console usage page previews at most the first 10,000 records and offers page sizes up to
// 50. This lightweight page keeps its own budgets so one refresh stays fast: at most 20 pages of
// 50 records, bounded further by a wall-clock deadline.
const PAGE_SIZE = 50;
const MAX_PAGES = 20;
const MAX_ROWS = PAGE_SIZE * MAX_PAGES;
const MAX_ENTRY_ROWS_RETURNED = 200;
const REQUEST_TIMEOUT_MS = 15_000;
const DEADLINE_MS = 25_000;
const MAX_TOKEN_VALUE = 1e15;
const MAX_MONEY_VALUE = 1e9;
const MAX_TEXT_LENGTH = 200;
const CACHE_MAX_ENTRIES = 8;

const numberLikeSchema = z
  .union([z.string().trim().max(64), z.number().finite(), z.null()])
  .optional();
const tokenField = z.number().int().nonnegative().max(MAX_TOKEN_VALUE).nullable().optional();

const rawEntrySchema = z.object({
  id: z.string().min(1).max(MAX_TEXT_LENGTH),
  createdAt: z.string().max(64),
  model: z.string().max(MAX_TEXT_LENGTH).nullable().optional(),
  usageType: z.enum(["design_plan", "payg"]).nullable().optional(),
  amountUsd: numberLikeSchema,
  listChargedUsd: numberLikeSchema,
  inputTokens: tokenField,
  outputTokens: tokenField,
  cacheReadTokens: tokenField,
  cacheWriteTokens: tokenField,
  apiKeyName: z.string().max(MAX_TEXT_LENGTH).nullable().optional(),
});

type RawEntry = z.infer<typeof rawEntrySchema>;

const usagePageSchema = z.object({
  entries: z.array(rawEntrySchema).max(PAGE_SIZE),
  nextCursor: z.string().min(1).max(1024).optional(),
  hasMore: z.boolean().optional(),
  totalCount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  source: z.enum(["doris", "postgres"]).optional(),
});

const usageSummaryEnvelopeSchema = z.object({
  source: z.enum(["doris", "postgres"]).optional(),
  summary: z.object({
    totalRequests: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    inputTokens: z.number().int().nonnegative().max(MAX_TOKEN_VALUE),
    outputTokens: z.number().int().nonnegative().max(MAX_TOKEN_VALUE),
    cacheReadTokens: z.number().int().nonnegative().max(MAX_TOKEN_VALUE),
    cacheWriteTokens: z.number().int().nonnegative().max(MAX_TOKEN_VALUE),
    totalTokens: z.number().int().nonnegative().max(MAX_TOKEN_VALUE),
    activeModelsCount: z.number().int().nonnegative().max(100_000),
  }),
});

type SummaryEnvelope = z.infer<typeof usageSummaryEnvelopeSchema>;

const workspaceSchema = z.object({
  workspaceId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  workspaceName: z.string().max(MAX_TEXT_LENGTH).nullable().optional(),
  permissions: z
    .object({
      canViewUsage: z.boolean().optional(),
    })
    .optional(),
});

function fail(code: UsageRecordsErrorCode, httpStatus?: number): UsageRecordsOutput {
  return httpStatus === undefined
    ? { status: "error", code }
    : { status: "error", code, httpStatus };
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

function tokenNumber(value: unknown): number {
  const parsed =
    typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.min(Math.floor(parsed), MAX_TOKEN_VALUE);
}

function moneyNumber(value: unknown): number {
  const parsed =
    typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? Math.min(Math.abs(parsed), MAX_MONEY_VALUE) : 0;
}

function roundMoney(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** The console shows Design Plan calls at list price and pay-as-you-go calls at their charge. */
function entryCostUsd(entry: RawEntry): number {
  const raw =
    entry.usageType === "design_plan"
      ? (entry.listChargedUsd ?? entry.amountUsd)
      : entry.amountUsd;
  return moneyNumber(raw);
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Matches the console's range picker: 7 days sends no `from`; 30 days starts 30 days ago. */
function rangeFrom(range: UsageRange, now: Date): string | null {
  if (range !== "30") return null;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 29);
  return start.toISOString();
}

function buildAxis(range: UsageRange, fromIso: string | null, now: Date): string[] {
  const end = new Date(now);
  end.setHours(0, 0, 0, 0);
  const start = new Date(end);
  if (fromIso) {
    const parsed = new Date(fromIso);
    start.setTime(Number.isFinite(parsed.getTime()) ? parsed.getTime() : end.getTime());
    start.setHours(0, 0, 0, 0);
  } else {
    start.setDate(end.getDate() - (range === "30" ? 29 : 6));
  }
  const axis: string[] = [];
  const cursor = new Date(start);
  while (cursor.getTime() <= end.getTime() && axis.length < 62) {
    axis.push(localDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  if (axis.length === 0) axis.push(localDateKey(end));
  return axis;
}

type FlatEntry = {
  id: string;
  createdAt: string | null;
  timestamp: number | null;
  dateKey: string | null;
  model: string;
  usageType: "design_plan" | "payg" | null;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  costUsd: number;
  apiKeyName: string | null;
};

function flattenEntry(raw: RawEntry): FlatEntry {
  const timestamp = Date.parse(raw.createdAt);
  const created = Number.isFinite(timestamp) ? new Date(timestamp) : null;
  const inputTokens = tokenNumber(raw.inputTokens);
  const outputTokens = tokenNumber(raw.outputTokens);
  const cacheReadTokens = tokenNumber(raw.cacheReadTokens);
  const cacheWriteTokens = tokenNumber(raw.cacheWriteTokens);
  return {
    id: raw.id,
    createdAt: created ? created.toISOString() : null,
    timestamp: created ? timestamp : null,
    dateKey: created ? localDateKey(created) : null,
    model: raw.model?.trim() ?? "",
    usageType: raw.usageType ?? null,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    // `inputTokens` already includes cache reads and writes (the console subtracts them for its
    // "Input (excluding cache)" line), so total tokens is input + output like the summary API.
    totalTokens: inputTokens + outputTokens,
    costUsd: entryCostUsd(raw),
    apiKeyName: raw.apiKeyName?.trim() || null,
  };
}

function emptyMetric(): UsageMetric {
  return {
    requests: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    totalTokens: 0,
    costUsd: 0,
  };
}

function addEntry(metric: UsageMetric, entry: FlatEntry): void {
  metric.requests += 1;
  metric.inputTokens += entry.inputTokens;
  metric.outputTokens += entry.outputTokens;
  metric.cacheReadTokens += entry.cacheReadTokens;
  metric.cacheWriteTokens += entry.cacheWriteTokens;
  metric.totalTokens += entry.totalTokens;
  metric.costUsd += entry.costUsd;
}

function roundMetric(metric: UsageMetric): UsageMetric {
  return {
    requests: metric.requests,
    inputTokens: metric.inputTokens,
    outputTokens: metric.outputTokens,
    cacheReadTokens: metric.cacheReadTokens,
    cacheWriteTokens: metric.cacheWriteTokens,
    totalTokens: metric.totalTokens,
    costUsd: roundMoney(metric.costUsd),
  };
}

function remainingBudget(deadline: number, clock: () => number): number {
  return deadline - clock();
}

function requestTimeout(remaining: number): number {
  return Math.max(1, Math.min(REQUEST_TIMEOUT_MS, remaining));
}

function hostTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === "string" && zone.length > 0 && zone.length <= 64 ? zone : null;
  } catch {
    return null;
  }
}

async function readSummary(
  fetchApi: typeof fetch,
  base: string,
  headers: Record<string, string>,
  fromIso: string | null,
  deadline: number,
  clock: () => number,
): Promise<{ kind: "ok"; data: SummaryEnvelope } | { kind: "failure"; output: UsageRecordsOutput }> {
  const remaining = remainingBudget(deadline, clock);
  if (remaining <= 0) return { kind: "failure", output: fail("network") };
  const query = fromIso ? `?from=${encodeURIComponent(fromIso)}` : "";
  const call = await getJson(
    fetchApi,
    `${base}/billing/usage/summary${query}`,
    headers,
    requestTimeout(remaining),
  );
  if ("failure" in call) return { kind: "failure", output: fail("network") };
  const response = call.response;
  if (response.status === 401)
    return { kind: "failure", output: fail("unauthorized", 401) };
  if (response.status === 403) return { kind: "failure", output: fail("forbidden", 403) };
  if (!response.ok) return { kind: "failure", output: fail("http", response.status) };
  const parsed = usageSummaryEnvelopeSchema.safeParse(call.body);
  if (!parsed.success) return { kind: "failure", output: fail("invalid") };
  return { kind: "ok", data: parsed.data };
}

export async function listUsageAccounts(
  settings: RecordsSettingsHandle,
): Promise<UsageAccountsOutput> {
  const state = await settings.read();
  if (state.status !== "ready") return { status: "error", code: "settings_invalid" };
  const seen = new Set<string>();
  const accounts: UsageAccountOption[] = [];
  for (const account of state.values.accounts) {
    const cookie = normalizeCookie(account.cookie);
    if (seen.has(cookie)) continue;
    seen.add(cookie);
    accounts.push({
      id: account.id,
      label: account.label,
      fingerprint: sessionFingerprint(cookie),
    });
  }
  return { status: "ok", accounts };
}

type ParsedUsageRecordsInput = z.infer<typeof usageRecordsInputSchema>;
type UsageRecordsOk = Extract<UsageRecordsOutput, { status: "ok" }>;

type ResolvedInput =
  | { ok: true; input: ParsedUsageRecordsInput; cookie: string }
  | { ok: false; output: UsageRecordsOutput };

async function resolveInput(
  settings: RecordsSettingsHandle,
  input: unknown,
): Promise<ResolvedInput> {
  const parsed = usageRecordsInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, output: fail("invalid") };
  const state = await settings.read();
  if (state.status !== "ready") return { ok: false, output: fail("settings_invalid") };
  if (state.values.accounts.length === 0) return { ok: false, output: fail("no_accounts") };
  const account = state.values.accounts.find(
    (candidate) => candidate.id === parsed.data.accountId,
  );
  if (!account) return { ok: false, output: fail("account_missing") };
  return { ok: true, input: parsed.data, cookie: normalizeCookie(account.cookie) };
}

function sessionFingerprint(cookie: string): string {
  return createHash("sha256").update(cookie).digest("hex").slice(0, 12);
}

async function loadUsageRecords(
  cookie: string,
  requestedRange: UsageRange,
  fetchApi: typeof fetch,
  now: Date,
  clock: () => number,
): Promise<UsageRecordsOutput> {
  const deadline = clock() + DEADLINE_MS;
  const workspaceRemaining = remainingBudget(deadline, clock);
  if (workspaceRemaining <= 0) return fail("network");
  const workspaceCall = await getJson(
    fetchApi,
    `${API_BASE}/v1/workspaces/current`,
    headersFor(cookie),
    requestTimeout(workspaceRemaining),
  );
  if ("failure" in workspaceCall) return fail("network");
  const workspaceResponse = workspaceCall.response;
  if (workspaceResponse.status === 401 || workspaceResponse.status === 403) {
    return fail("unauthorized", workspaceResponse.status);
  }
  if (!workspaceResponse.ok) return fail("http", workspaceResponse.status);
  const workspaceParsed = workspaceSchema.safeParse(workspaceCall.body);
  if (!workspaceParsed.success) return fail("invalid");
  const workspace = workspaceParsed.data;
  if (workspace.permissions?.canViewUsage === false) return fail("forbidden", 403);

  const workspaceId = workspace.workspaceId;
  const base = `${API_BASE}/v1/workspaces/${encodeURIComponent(workspaceId)}`;
  const headers = headersFor(cookie, workspaceId);

  let effectiveRange: UsageRange = requestedRange;
  let fromIso = rangeFrom(requestedRange, now);
  let summaryResult = await readSummary(fetchApi, base, headers, fromIso, deadline, clock);
  if (summaryResult.kind === "failure") return summaryResult.output;
  // The postgres-backed workspaces only keep 7 days; the console resets its range picker to 7.
  if (requestedRange === "30" && summaryResult.data.source === "postgres") {
    effectiveRange = "7";
    fromIso = null;
    summaryResult = await readSummary(fetchApi, base, headers, null, deadline, clock);
    if (summaryResult.kind === "failure") return summaryResult.output;
  }

  const rawEntries: RawEntry[] = [];
  let source: "doris" | "postgres" | null = summaryResult.data.source ?? null;
  let cursor: string | undefined;
  let complete = false;
  let totalCount: number | undefined;

  for (let page = 0; page < MAX_PAGES; page++) {
    const remaining = remainingBudget(deadline, clock);
    if (remaining <= 0) break;
    const params = new URLSearchParams();
    params.set("limit", String(PAGE_SIZE));
    if (cursor) params.set("cursor", cursor);
    if (fromIso) params.set("from", fromIso);
    const call = await getJson(
      fetchApi,
      `${base}/billing/usage?${params.toString()}`,
      headers,
      requestTimeout(remaining),
    );
    if ("failure" in call) return fail("network");
    const response = call.response;
    if (response.status === 401) return fail("unauthorized", 401);
    if (response.status === 403) return fail("forbidden", 403);
    if (!response.ok) return fail("http", response.status);
    const parsedPage = usagePageSchema.safeParse(call.body);
    if (!parsedPage.success) return fail("invalid");
    const payload = parsedPage.data;
    for (const entry of payload.entries) {
      if (rawEntries.length >= MAX_ROWS) break;
      rawEntries.push(entry);
    }
    if (payload.source) source = payload.source;
    if (payload.totalCount !== undefined) totalCount = payload.totalCount;
    const hasMore = payload.hasMore === true;
    if (payload.nextCursor) cursor = payload.nextCursor;
    if (!hasMore) {
      complete = true;
      break;
    }
    if (!cursor) break;
    if (rawEntries.length >= MAX_ROWS) break;
  }
  if (totalCount !== undefined && rawEntries.length >= totalCount) complete = true;

  const axis = buildAxis(effectiveRange, fromIso, now);
  const axisDates = new Set(axis);
  const flatEntries = rawEntries
    .map(flattenEntry)
    .filter((entry) => entry.dateKey !== null && axisDates.has(entry.dateKey));

  const modelTotals = new Map<string, UsageMetric>();
  const dayTotals = new Map<string, UsageMetric>();
  const dayModels = new Map<string, Map<string, UsageMetric>>();
  for (const date of axis) {
    dayTotals.set(date, emptyMetric());
    dayModels.set(date, new Map());
  }

  let totalCostUsd = 0;
  for (const entry of flatEntries) {
    totalCostUsd += entry.costUsd;
    let modelMetric = modelTotals.get(entry.model);
    if (!modelMetric) {
      modelMetric = emptyMetric();
      modelTotals.set(entry.model, modelMetric);
    }
    addEntry(modelMetric, entry);
    if (!entry.dateKey) continue;
    const dayMetric = dayTotals.get(entry.dateKey);
    const modelsOfDay = dayModels.get(entry.dateKey);
    if (!dayMetric || !modelsOfDay) continue;
    addEntry(dayMetric, entry);
    let dayModelMetric = modelsOfDay.get(entry.model);
    if (!dayModelMetric) {
      dayModelMetric = emptyMetric();
      modelsOfDay.set(entry.model, dayModelMetric);
    }
    addEntry(dayModelMetric, entry);
  }

  const models: UsageModelMetric[] = [...modelTotals.entries()]
    .map(([model, metric]) => ({ model, ...roundMetric(metric) }))
    .sort(
      (a, b) =>
        b.costUsd - a.costUsd ||
        b.totalTokens - a.totalTokens ||
        a.model.localeCompare(b.model),
    );

  const days: UsageDay[] = axis.map((date) => {
    const total = roundMetric(dayTotals.get(date) ?? emptyMetric());
    const modelsOfDay = dayModels.get(date) ?? new Map<string, UsageMetric>();
    const dayModelRows = [...modelsOfDay.entries()]
      .map(([model, metric]) => ({ model, ...roundMetric(metric) }))
      .sort(
        (a, b) =>
          b.totalTokens - a.totalTokens ||
          b.costUsd - a.costUsd ||
          a.model.localeCompare(b.model),
      );
    return { date, ...total, models: dayModelRows };
  });

  const sortedEntries = [...flatEntries].sort((a, b) => {
    const aTime = a.timestamp ?? Number.NEGATIVE_INFINITY;
    const bTime = b.timestamp ?? Number.NEGATIVE_INFINITY;
    return bTime - aTime || a.id.localeCompare(b.id);
  });
  const entries: UsageEntry[] = sortedEntries
    .slice(0, MAX_ENTRY_ROWS_RETURNED)
    .map((entry) => ({
      id: entry.id,
      createdAt: entry.createdAt,
      model: entry.model || null,
      usageType: entry.usageType,
      inputTokens: entry.inputTokens,
      outputTokens: entry.outputTokens,
      cacheReadTokens: entry.cacheReadTokens,
      cacheWriteTokens: entry.cacheWriteTokens,
      totalTokens: entry.totalTokens,
      costUsd: roundMoney(entry.costUsd),
      apiKeyName: entry.apiKeyName,
    }));

  const summary: UsageSummary = summaryResult.data.summary;

  return {
    status: "ok",
    workspaceName: workspace.workspaceName?.trim() || null,
    requestedRange,
    effectiveRange,
    generatedAt: now.toISOString(),
    timeZone: hostTimeZone(),
    fromCache: false,
    source,
    entriesCovered: flatEntries.length,
    entriesComplete: complete,
    summary,
    costUsd: roundMoney(totalCostUsd),
    models,
    days,
    entries,
  };
}

export async function fetchUsageRecords(
  settings: RecordsSettingsHandle,
  input: unknown,
  fetchApi: typeof fetch = fetch,
  now: Date = new Date(),
  clock: () => number = Date.now,
): Promise<UsageRecordsOutput> {
  const resolved = await resolveInput(settings, input);
  if (!resolved.ok) return resolved.output;
  return loadUsageRecords(resolved.cookie, resolved.input.range, fetchApi, now, clock);
}

export interface UsageRecordsServiceOptions {
  fetchApi?: typeof fetch;
  now?: () => Date;
  clock?: () => number;
}

export interface UsageRecordsService {
  handle(input: unknown): Promise<UsageRecordsOutput>;
  clearCache(): void;
}

/**
 * Serves the last successful reading for an account/range immediately (stale-while-revalidate)
 * while a refresh request re-fetches upstream. The cache is a bounded LRU keyed by account and
 * range and is invalidated when the stored session Cookie changes.
 */
export function createUsageRecordsService(
  settings: RecordsSettingsHandle,
  options: UsageRecordsServiceOptions = {},
): UsageRecordsService {
  const fetchApi = options.fetchApi ?? fetch;
  const now = options.now ?? (() => new Date());
  const clock = options.clock ?? Date.now;
  type CacheEntry = { output: UsageRecordsOk; fingerprint: string };
  const cache = new Map<string, CacheEntry>();
  const inFlight = new Map<string, Promise<UsageRecordsOutput>>();
  const latestFingerprint = new Map<string, string>();
  let generation = 0;

  const touch = (key: string, entry: CacheEntry): void => {
    cache.delete(key);
    cache.set(key, entry);
  };

  const store = (key: string, fingerprint: string, output: UsageRecordsOk): void => {
    touch(key, { output: { ...output, fromCache: false }, fingerprint });
    while (cache.size > CACHE_MAX_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  };

  return {
    clearCache: () => {
      generation += 1;
      cache.clear();
      latestFingerprint.clear();
    },
    async handle(input) {
      const resolved = await resolveInput(settings, input);
      if (!resolved.ok) return resolved.output;
      const { input: parsed, cookie } = resolved;
      const fingerprint = sessionFingerprint(cookie);
      const key = `${parsed.accountId}\0${parsed.range}`;
      latestFingerprint.set(key, fingerprint);

      if (!parsed.refresh) {
        const cached = cache.get(key);
        if (cached && cached.fingerprint === fingerprint) {
          touch(key, cached);
          return { ...cached.output, fromCache: true };
        }
        if (cached) cache.delete(key);
      }

      const flightKey = `${key}\0${fingerprint}`;
      const existing = inFlight.get(flightKey);
      if (existing) return existing;
      const startedGeneration = generation;
      const promise = loadUsageRecords(cookie, parsed.range, fetchApi, now(), clock)
        .then((output) => {
          if (
            output.status === "ok" &&
            generation === startedGeneration &&
            latestFingerprint.get(key) === fingerprint
          ) {
            store(key, fingerprint, output);
          }
          return output;
        })
        .finally(() => {
          if (inFlight.get(flightKey) === promise) inFlight.delete(flightKey);
        });
      inFlight.set(flightKey, promise);
      return promise;
    },
  };
}

export function registerUsageRecords(
  server: PluginServerContext,
  settings: RecordsSettingsHandle,
): void {
  const service = createUsageRecordsService(settings);
  server.handle(usageRecordsRpc, (input) => service.handle(input));
  server.handle(usageAccountsRpc, () => listUsageAccounts(settings));
}
