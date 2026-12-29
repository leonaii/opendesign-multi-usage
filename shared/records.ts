import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const USAGE_RANGES = ["7", "30"] as const;
export const usageRangeSchema = z.enum(USAGE_RANGES);
export type UsageRange = z.infer<typeof usageRangeSchema>;

export const usageRecordsInputSchema = z.object({
  accountId: z.string().min(1).max(64),
  range: usageRangeSchema.default("7"),
  refresh: z.boolean().default(false),
});
export type UsageRecordsInput = z.input<typeof usageRecordsInputSchema>;

const metricFields = {
  requests: z.number().int().nonnegative(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cacheReadTokens: z.number().int().nonnegative(),
  cacheWriteTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative(),
};

export const usageMetricSchema = z.object(metricFields);
export type UsageMetric = z.infer<typeof usageMetricSchema>;

export const usageModelMetricSchema = usageMetricSchema.extend({
  model: z.string(),
});
export type UsageModelMetric = z.infer<typeof usageModelMetricSchema>;

export const usageDaySchema = usageMetricSchema.extend({
  date: z.string(),
  models: z.array(usageModelMetricSchema),
});
export type UsageDay = z.infer<typeof usageDaySchema>;

export const usageEntrySchema = z.object({
  id: z.string(),
  createdAt: z.string().nullable(),
  model: z.string().nullable(),
  usageType: z.enum(["design_plan", "payg"]).nullable(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cacheReadTokens: z.number().int().nonnegative(),
  cacheWriteTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative(),
  apiKeyName: z.string().nullable(),
});
export type UsageEntry = z.infer<typeof usageEntrySchema>;

export const usageSummarySchema = z.object({
  totalRequests: z.number().int().nonnegative(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cacheReadTokens: z.number().int().nonnegative(),
  cacheWriteTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  activeModelsCount: z.number().int().nonnegative(),
});
export type UsageSummary = z.infer<typeof usageSummarySchema>;

export const usageRecordsErrorCodeSchema = z.enum([
  "no_accounts",
  "account_missing",
  "settings_invalid",
  "unauthorized",
  "forbidden",
  "http",
  "invalid",
  "network",
]);
export type UsageRecordsErrorCode = z.infer<typeof usageRecordsErrorCodeSchema>;

export const usageRecordsOutputSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ok"),
    workspaceName: z.string().nullable(),
    requestedRange: usageRangeSchema,
    effectiveRange: usageRangeSchema,
    generatedAt: z.string(),
    timeZone: z.string().nullable(),
    fromCache: z.boolean(),
    source: z.enum(["doris", "postgres"]).nullable(),
    entriesCovered: z.number().int().nonnegative(),
    entriesComplete: z.boolean(),
    summary: usageSummarySchema,
    costUsd: z.number().nonnegative(),
    models: z.array(usageModelMetricSchema),
    days: z.array(usageDaySchema),
    entries: z.array(usageEntrySchema),
  }),
  z.object({
    status: z.literal("error"),
    code: usageRecordsErrorCodeSchema,
    httpStatus: z.number().int().optional(),
  }),
]);
export type UsageRecordsOutput = z.infer<typeof usageRecordsOutputSchema>;
export type UsageRecordsSuccess = Extract<UsageRecordsOutput, { status: "ok" }>;

export const usageRecordsRpc = defineRpc({
  name: "opendesign-multi-usage.usage.records",
  input: usageRecordsInputSchema,
  output: usageRecordsOutputSchema,
});

export const usageAccountOptionSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().max(80),
  fingerprint: z.string().length(12),
});
export type UsageAccountOption = z.infer<typeof usageAccountOptionSchema>;

export const usageAccountsOutputSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ok"),
    accounts: z.array(usageAccountOptionSchema),
  }),
  z.object({
    status: z.literal("error"),
    code: z.literal("settings_invalid"),
  }),
]);
export type UsageAccountsOutput = z.infer<typeof usageAccountsOutputSchema>;

export const usageAccountsRpc = defineRpc({
  name: "opendesign-multi-usage.usage.accounts",
  input: z.object({}),
  output: usageAccountsOutputSchema,
});
