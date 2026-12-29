import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginClientContext, PluginScreenProps } from "@getpaseo/plugin/client";
import { useTranslation } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type {
  UsageAccountOption,
  UsageMetric,
  UsageModelMetric,
  UsageRange,
  UsageRecordsOutput,
  UsageRecordsSuccess,
} from "../shared/records";
import { usageAccountsRpc, usageRecordsRpc } from "../shared/records";
import {
  formatClockTime,
  formatCompact,
  formatEntryDateTime,
  formatPercent,
  formatShortDate,
  formatUsd,
} from "../shared/format";
import { messages } from "./messages";

export interface UsageScreenProps extends PluginScreenProps {
  client: PluginClientContext;
}

type MetricKey = "total" | "input" | "output" | "cache";

const METRIC_KEYS: readonly MetricKey[] = ["total", "input", "output", "cache"];
const METRIC_LABEL_KEYS = {
  total: "usage.metricTotal",
  input: "usage.metricInput",
  output: "usage.metricOutput",
  cache: "usage.metricCache",
} as const;

const MODEL_COLORS = [
  "#10B981",
  "#8B5CF6",
  "#3B82F6",
  "#F59E0B",
  "#EC4899",
  "#14B8A6",
  "#F97316",
  "#6366F1",
];

type MetricSource = Pick<
  UsageMetric,
  "inputTokens" | "outputTokens" | "cacheReadTokens" | "cacheWriteTokens" | "totalTokens"
>;

function metricValue(metric: MetricSource, key: MetricKey): number {
  switch (key) {
    case "input":
      return metric.inputTokens;
    case "output":
      return metric.outputTokens;
    case "cache":
      return metric.cacheReadTokens + metric.cacheWriteTokens;
    default:
      return metric.totalTokens;
  }
}

function Card({
  theme,
  children,
  style,
}: {
  theme: PluginTheme;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        {
          backgroundColor: theme.colors.surface1,
          borderColor: theme.colors.border,
          borderWidth: 1,
          borderRadius: 12,
          padding: 16,
          gap: 10,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

function Pill({
  theme,
  label,
  active,
  onPress,
  disabled,
}: {
  theme: PluginTheme;
  label: string;
  active: boolean;
  onPress(): void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active ? theme.colors.accent : theme.colors.border,
        backgroundColor: active ? theme.colors.accent : theme.colors.surface2,
        opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
      })}
    >
      <Text
        style={{
          color: active ? theme.colors.accentForeground : theme.colors.foreground,
          fontSize: 12,
          fontWeight: "600",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function ActionButton({
  theme,
  label,
  onPress,
  primary,
  busy,
  disabled,
}: {
  theme: PluginTheme;
  label: string;
  onPress(): void;
  primary?: boolean;
  busy?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={!!disabled || !!busy}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 8,
        borderWidth: primary ? 0 : 1,
        borderColor: theme.colors.border,
        backgroundColor: primary ? theme.colors.accent : theme.colors.surface2,
        opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
      })}
    >
      {busy ? (
        <ActivityIndicator
          size="small"
          color={primary ? theme.colors.accentForeground : theme.colors.foregroundMuted}
        />
      ) : null}
      <Text
        style={{
          color: primary ? theme.colors.accentForeground : theme.colors.foreground,
          fontSize: 13,
          fontWeight: "600",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function StatCard({
  theme,
  label,
  value,
  hint,
}: {
  theme: PluginTheme;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: 132,
        minWidth: 124,
        backgroundColor: theme.colors.surface1,
        borderColor: theme.colors.border,
        borderWidth: 1,
        borderRadius: 12,
        padding: 14,
        gap: 4,
      }}
    >
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{label}</Text>
      <Text
        style={{
          color: theme.colors.foreground,
          fontSize: 20,
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
        }}
      >
        {value}
      </Text>
      {hint ? (
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>{hint}</Text>
      ) : null}
    </View>
  );
}

function SectionTitle({
  theme,
  title,
  hint,
  right,
}: {
  theme: PluginTheme;
  title: string;
  hint?: string;
  right?: ReactNode;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-end",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: 10,
      }}
    >
      <View style={{ gap: 2, flexShrink: 1 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 15, fontWeight: "600" }}>
          {title}
        </Text>
        {hint ? (
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{hint}</Text>
        ) : null}
      </View>
      {right ?? null}
    </View>
  );
}

function LoadingCard({ theme, label }: { theme: PluginTheme; label: string }) {
  return (
    <Card theme={theme}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>{label}</Text>
      </View>
    </Card>
  );
}

function TypeBadge({
  theme,
  label,
  tone,
}: {
  theme: PluginTheme;
  label: string;
  tone: "accent" | "muted";
}) {
  const color = tone === "accent" ? theme.colors.accent : theme.colors.foregroundMuted;
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: color,
        borderRadius: 999,
        paddingHorizontal: 7,
        paddingVertical: 1,
      }}
    >
      <Text style={{ color, fontSize: 10, fontWeight: "600" }}>{label}</Text>
    </View>
  );
}

function AxisLabels({ theme, days }: { theme: PluginTheme; days: string[] }) {
  if (days.length === 0) return null;
  const middle = days[Math.floor((days.length - 1) / 2)] ?? days[0]!;
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      {[days[0]!, middle, days[days.length - 1]!].map((date, index) => (
        <Text
          key={`${date}-${index}`}
          style={{ color: theme.colors.foregroundMuted, fontSize: 10, fontVariant: ["tabular-nums"] }}
        >
          {formatShortDate(date)}
        </Text>
      ))}
    </View>
  );
}

const CHART_HEIGHT = 168;

function DistributionCard({
  theme,
  data,
  metric,
  onMetricChange,
  modelColor,
}: {
  theme: PluginTheme;
  data: UsageRecordsSuccess;
  metric: MetricKey;
  onMetricChange(key: MetricKey): void;
  modelColor: Map<string, string>;
}) {
  const { t } = useTranslation(messages);
  const colors = theme.colors;
  const ordered = useMemo(
    () =>
      [...data.models].sort(
        (a, b) =>
          metricValue(b, metric) - metricValue(a, metric) || a.model.localeCompare(b.model),
      ),
    [data.models, metric],
  );
  const stackMax = Math.max(1, ...data.days.map((day) => metricValue(day, metric)));
  const legendTotal = ordered.reduce((sum, model) => sum + metricValue(model, metric), 0);
  const loadedTotalTokens = data.models.reduce((sum, model) => sum + model.totalTokens, 0);

  return (
    <Card theme={theme}>
      <SectionTitle
        theme={theme}
        title={t("usage.distributionTitle")}
        hint={t("usage.distributionSubtitle", {
          tokens: formatCompact(loadedTotalTokens),
          days: data.days.length,
        })}
        right={
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {METRIC_KEYS.map((key) => (
              <Pill
                key={key}
                theme={theme}
                label={t(METRIC_LABEL_KEYS[key])}
                active={metric === key}
                onPress={() => onMetricChange(key)}
              />
            ))}
          </View>
        }
      />
      <View
        style={{
          height: CHART_HEIGHT,
          flexDirection: "row",
          alignItems: "flex-end",
          gap: 2,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
          marginTop: 4,
        }}
      >
        {data.days.map((day) => (
          <View
            key={day.date}
            style={{ flex: 1, height: CHART_HEIGHT, justifyContent: "flex-end" }}
          >
            {ordered.map((model) => {
              const item = day.models.find((row) => row.model === model.model);
              const value = item ? metricValue(item, metric) : 0;
              if (value <= 0) return null;
              return (
                <View
                  key={model.model || "__unknown"}
                  style={{
                    height: (value / stackMax) * CHART_HEIGHT,
                    backgroundColor: modelColor.get(model.model) ?? MODEL_COLORS[0],
                  }}
                />
              );
            })}
          </View>
        ))}
      </View>
      <AxisLabels theme={theme} days={data.days.map((day) => day.date)} />
      <View style={{ gap: 8, marginTop: 4 }}>
        {ordered.map((model) => {
          const value = metricValue(model, metric);
          return (
            <View key={model.model || "__unknown"} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 2,
                  backgroundColor: modelColor.get(model.model) ?? MODEL_COLORS[0],
                }}
              />
              <Text
                numberOfLines={1}
                style={{ flex: 1, color: colors.foreground, fontSize: 13 }}
              >
                {model.model || t("usage.unknownModel")}
              </Text>
              <Text
                style={{
                  color: colors.foreground,
                  fontSize: 13,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {formatCompact(value)}
              </Text>
              <Text
                style={{
                  color: colors.foregroundMuted,
                  fontSize: 12,
                  width: 46,
                  textAlign: "right",
                  fontVariant: ["tabular-nums"],
                }}
              >
                {formatPercent(value, legendTotal)}
              </Text>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const DAILY_HEIGHT = 140;

function DailyCard({ theme, data }: { theme: PluginTheme; data: UsageRecordsSuccess }) {
  const { t } = useTranslation(messages);
  const colors = theme.colors;
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const selectedDay = useMemo(() => {
    if (pickedDate) {
      const match = data.days.find((day) => day.date === pickedDate);
      if (match) return match;
    }
    return (
      [...data.days].reverse().find((day) => day.requests > 0) ??
      data.days[data.days.length - 1] ??
      null
    );
  }, [data.days, pickedDate]);
  const maxTotal = Math.max(1, ...data.days.map((day) => day.totalTokens));

  return (
    <Card theme={theme}>
      <SectionTitle theme={theme} title={t("usage.dailyTitle")} />
      <View
        style={{
          height: DAILY_HEIGHT,
          flexDirection: "row",
          alignItems: "flex-end",
          gap: 2,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        {data.days.map((day) => {
          const selected = selectedDay?.date === day.date;
          const height =
            day.totalTokens > 0 ? Math.max(3, (day.totalTokens / maxTotal) * (DAILY_HEIGHT - 4)) : 1;
          return (
            <Pressable
              key={day.date}
              accessibilityRole="button"
              accessibilityLabel={day.date}
              accessibilityState={{ selected }}
              onPress={() => setPickedDate(day.date)}
              style={{ flex: 1, height: DAILY_HEIGHT, justifyContent: "flex-end" }}
            >
              <View
                style={{
                  height,
                  borderRadius: 2,
                  backgroundColor: colors.accent,
                  opacity: day.totalTokens <= 0 ? 0.18 : selected ? 1 : 0.42,
                }}
              />
            </Pressable>
          );
        })}
      </View>
      <AxisLabels theme={theme} days={data.days.map((day) => day.date)} />
      {selectedDay ? (
        <Text style={{ color: colors.foreground, fontSize: 12, fontVariant: ["tabular-nums"] }}>
          {t("usage.dailySelected", {
            date: selectedDay.date,
            requests: selectedDay.requests,
            tokens: formatCompact(selectedDay.totalTokens),
            cost: formatUsd(selectedDay.costUsd),
            input: formatCompact(selectedDay.inputTokens),
            output: formatCompact(selectedDay.outputTokens),
            cache: formatCompact(selectedDay.cacheReadTokens),
          })}
        </Text>
      ) : null}
    </Card>
  );
}

function ModelTable({ theme, data }: { theme: PluginTheme; data: UsageRecordsSuccess }) {
  const { t } = useTranslation(messages);
  const colors = theme.colors;
  const columns: Array<{
    key: string;
    label: string;
    width: number;
    align: "left" | "right";
    value(model: UsageModelMetric): string;
  }> = [
    {
      key: "model",
      label: t("usage.colModel"),
      width: 200,
      align: "left",
      value: (model) => model.model || t("usage.unknownModel"),
    },
    {
      key: "requests",
      label: t("usage.colRequests"),
      width: 70,
      align: "right",
      value: (model) => formatCompact(model.requests),
    },
    {
      key: "input",
      label: t("usage.colInput"),
      width: 84,
      align: "right",
      value: (model) => formatCompact(model.inputTokens),
    },
    {
      key: "output",
      label: t("usage.colOutput"),
      width: 84,
      align: "right",
      value: (model) => formatCompact(model.outputTokens),
    },
    {
      key: "cacheRead",
      label: t("usage.colCacheRead"),
      width: 90,
      align: "right",
      value: (model) => formatCompact(model.cacheReadTokens),
    },
    {
      key: "total",
      label: t("usage.colTotal"),
      width: 96,
      align: "right",
      value: (model) => formatCompact(model.totalTokens),
    },
    {
      key: "cost",
      label: t("usage.colCost"),
      width: 80,
      align: "right",
      value: (model) => formatUsd(model.costUsd),
    },
  ];

  return (
    <Card theme={theme} style={{ paddingHorizontal: 0 }}>
      <View style={{ paddingHorizontal: 16 }}>
        <SectionTitle theme={theme} title={t("usage.modelTableTitle")} hint={t("usage.modelTableHint")} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
        <View>
          <View style={{ flexDirection: "row", paddingBottom: 8 }}>
            {columns.map((column) => (
              <Text
                key={column.key}
                style={{
                  width: column.width,
                  textAlign: column.align,
                  color: colors.foregroundMuted,
                  fontSize: 11,
                  fontWeight: "600",
                }}
              >
                {column.label}
              </Text>
            ))}
          </View>
          {data.models.map((model) => (
            <View
              key={model.model || "__unknown"}
              style={{
                flexDirection: "row",
                borderTopWidth: 1,
                borderTopColor: colors.border,
                paddingVertical: 8,
              }}
            >
              {columns.map((column) => (
                <Text
                  key={column.key}
                  numberOfLines={1}
                  style={{
                    width: column.width,
                    textAlign: column.align,
                    color: column.key === "model" ? colors.foreground : colors.foregroundMuted,
                    fontSize: 12,
                    fontWeight: column.key === "model" ? "600" : "400",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {column.value(model)}
                </Text>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </Card>
  );
}

const ENTRY_PAGE_SIZE = 50;

function EntriesCard({ theme, data }: { theme: PluginTheme; data: UsageRecordsSuccess }) {
  const { t } = useTranslation(messages);
  const colors = theme.colors;
  const [visible, setVisible] = useState(ENTRY_PAGE_SIZE);
  const entries = data.entries.slice(0, visible);

  return (
    <Card theme={theme}>
      <SectionTitle
        theme={theme}
        title={t("usage.entriesTitle")}
        hint={
          data.entries.length > 0
            ? t("usage.entriesHint", { shown: entries.length, covered: data.entriesCovered })
            : undefined
        }
      />
      {data.entries.length === 0 ? (
        <Text style={{ color: colors.foregroundMuted, fontSize: 13 }}>{t("usage.entriesEmpty")}</Text>
      ) : (
        <View>
          {entries.map((entry) => (
            <View
              key={entry.id}
              style={{
                borderTopWidth: 1,
                borderTopColor: colors.border,
                paddingVertical: 10,
                gap: 4,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text
                  numberOfLines={1}
                  style={{ flex: 1, color: colors.foreground, fontSize: 13, fontWeight: "600" }}
                >
                  {entry.model ?? t("usage.unknownModel")}
                </Text>
                <Text
                  style={{
                    color: colors.foreground,
                    fontSize: 13,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {formatUsd(entry.costUsd)}
                </Text>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>
                  {formatEntryDateTime(entry.createdAt, data.timeZone)}
                </Text>
                <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>
                  {t("usage.entryTokens", {
                    input: formatCompact(entry.inputTokens),
                    output: formatCompact(entry.outputTokens),
                    cache: formatCompact(entry.cacheReadTokens),
                  })}
                </Text>
                {entry.usageType ? (
                  <TypeBadge
                    theme={theme}
                    label={
                      entry.usageType === "design_plan"
                        ? t("usage.typeDesignPlan")
                        : t("usage.typePayg")
                    }
                    tone={entry.usageType === "design_plan" ? "accent" : "muted"}
                  />
                ) : null}
                {entry.apiKeyName ? (
                  <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>{entry.apiKeyName}</Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      )}
      {visible < data.entries.length ? (
        <View style={{ flexDirection: "row" }}>
          <ActionButton
            theme={theme}
            label={t("usage.entriesMore")}
            onPress={() => setVisible((count) => count + ENTRY_PAGE_SIZE)}
          />
        </View>
      ) : null}
    </Card>
  );
}

export function UsageScreen({ theme, client, layout }: UsageScreenProps) {
  const { t } = useTranslation(messages);
  const colors = theme.colors;
  const [accounts, setAccounts] = useState<UsageAccountOption[] | null>(null);
  const [accountsFailed, setAccountsFailed] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [range, setRange] = useState<UsageRange>("7");
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [resultEntry, setResultEntry] = useState<{
    key: string;
    output: UsageRecordsOutput;
  } | null>(null);
  const requestSeq = useRef(0);
  const [metric, setMetric] = useState<MetricKey>("total");
  const requestKey = accountId ? `${accountId}:${range}` : "";

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const next = await client.rpc(usageAccountsRpc, {});
        if (!active) return;
        if (next.status === "ok") {
          setAccounts(next.accounts);
          setAccountsFailed(false);
        } else {
          setAccountsFailed(true);
        }
      } catch {
        if (active) setAccountsFailed(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [client, reloadKey]);

  useEffect(() => {
    if (!accounts || accounts.length === 0) {
      setAccountId("");
      return;
    }
    if (!accounts.some((account) => account.id === accountId)) {
      setAccountId(accounts[0]?.id ?? "");
    }
  }, [accounts, accountId]);

  useEffect(() => {
    if (!accountId) {
      requestSeq.current += 1;
      setResultEntry(null);
      setLoading(false);
      return;
    }
    const key = `${accountId}:${range}`;
    const seq = ++requestSeq.current;
    let active = true;
    setLoading(true);
    void (async () => {
      try {
        const next = await client.rpc(usageRecordsRpc, { accountId, range });
        if (active && seq === requestSeq.current) setResultEntry({ key, output: next });
      } catch {
        if (active && seq === requestSeq.current) {
          setResultEntry({ key, output: { status: "error", code: "network" } });
        }
      } finally {
        if (active && seq === requestSeq.current) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [client, accountId, range, reloadKey]);

  const result =
    resultEntry && resultEntry.key === requestKey ? resultEntry.output : null;
  const ok = result?.status === "ok" ? result : null;
  const modelColor = useMemo(() => {
    const map = new Map<string, string>();
    ok?.models.forEach((model, index) => {
      map.set(model.model, MODEL_COLORS[index % MODEL_COLORS.length] ?? "#10B981");
    });
    return map;
  }, [ok]);

  const openSettings = () => client.openSettings("accounts");
  const describeError = (error: Extract<UsageRecordsOutput, { status: "error" }>): string => {
    switch (error.code) {
      case "no_accounts":
        return t("usage.errorNoAccounts");
      case "account_missing":
        return t("usage.errorAccountMissing");
      case "settings_invalid":
        return t("usage.errorSettingsInvalid");
      case "unauthorized":
        return t("usage.errorUnauthorized");
      case "forbidden":
        return t("usage.errorForbidden");
      case "http":
        return t("usage.errorHttp", { status: error.httpStatus ?? 0 });
      case "invalid":
        return t("usage.errorInvalid");
      default:
        return t("usage.errorNetwork");
    }
  };
  const subtitle = ok
    ? `${ok.workspaceName ?? t("usage.workspaceFallback")} · ${t("usage.updatedAt", {
        time: formatClockTime(new Date(ok.generatedAt), ok.timeZone),
      })}`
    : t("usage.subtitle");

  const controls = (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
      <Pill
        theme={theme}
        label={t("usage.range7")}
        active={range === "7"}
        onPress={() => setRange("7")}
      />
      <Pill
        theme={theme}
        label={t("usage.range30")}
        active={range === "30"}
        onPress={() => setRange("30")}
      />
      <ActionButton
        theme={theme}
        label={loading ? t("usage.refreshing") : t("usage.refresh")}
        onPress={() => setReloadKey((key) => key + 1)}
        busy={loading}
        disabled={!accountId}
      />
    </View>
  );

  let body: ReactNode;
  if (accounts === null && !accountsFailed) {
    body = <LoadingCard theme={theme} label={t("usage.loading")} />;
  } else if (accounts === null) {
    body = (
      <Card theme={theme}>
        <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600" }}>
          {t("usage.settingsErrorTitle")}
        </Text>
        <Text style={{ color: colors.foregroundMuted, fontSize: 13 }}>
          {t("usage.settingsErrorHint")}
        </Text>
        <View style={{ flexDirection: "row" }}>
          <ActionButton theme={theme} label={t("usage.openSettings")} onPress={openSettings} />
        </View>
      </Card>
    );
  } else if (accounts.length === 0) {
    body = (
      <Card theme={theme}>
        <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600" }}>
          {t("usage.noAccountsTitle")}
        </Text>
        <Text style={{ color: colors.foregroundMuted, fontSize: 13 }}>
          {t("usage.noAccountsHint")}
        </Text>
        <View style={{ flexDirection: "row" }}>
          <ActionButton theme={theme} label={t("usage.openSettings")} onPress={openSettings} />
        </View>
      </Card>
    );
  } else if (result?.status === "error") {
    body = (
      <Card theme={theme}>
        <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600" }}>
          {t("usage.errorTitle")}
        </Text>
        <Text style={{ color: colors.foregroundMuted, fontSize: 13 }}>
          {describeError(result)}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <ActionButton
            theme={theme}
            label={t("common.retry")}
            onPress={() => setReloadKey((key) => key + 1)}
            primary
          />
          {result.code === "unauthorized" ||
          result.code === "no_accounts" ||
          result.code === "account_missing" ||
          result.code === "settings_invalid" ? (
            <ActionButton theme={theme} label={t("usage.openSettings")} onPress={openSettings} />
          ) : null}
        </View>
      </Card>
    );
  } else if (!ok) {
    body = <LoadingCard theme={theme} label={t("usage.loading")} />;
  } else {
    const summary = ok.summary;
    const hasUsage = summary.totalRequests > 0 || ok.models.length > 0;
    const overview = (
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <StatCard
          theme={theme}
          label={t("usage.summaryRequests")}
          value={formatCompact(summary.totalRequests)}
        />
        <StatCard
          theme={theme}
          label={t("usage.summaryTotalTokens")}
          value={formatCompact(summary.totalTokens)}
          hint={String(summary.totalTokens)}
        />
        <StatCard
          theme={theme}
          label={t("usage.summaryInput")}
          value={formatCompact(summary.inputTokens)}
        />
        <StatCard
          theme={theme}
          label={t("usage.summaryOutput")}
          value={formatCompact(summary.outputTokens)}
        />
        <StatCard
          theme={theme}
          label={t("usage.summaryCacheRead")}
          value={formatCompact(summary.cacheReadTokens)}
        />
        <StatCard
          theme={theme}
          label={t("usage.summaryCacheWrite")}
          value={formatCompact(summary.cacheWriteTokens)}
        />
        <StatCard
          theme={theme}
          label={t("usage.summaryCost")}
          value={formatUsd(ok.costUsd)}
          hint={
            ok.entriesComplete
              ? undefined
              : t("usage.costPartial", { count: ok.entriesCovered })
          }
        />
        <StatCard
          theme={theme}
          label={t("usage.summaryModels")}
          value={String(summary.activeModelsCount)}
        />
      </View>
    );
    body = (
      <View style={{ gap: 16 }}>
        {ok.effectiveRange !== ok.requestedRange ? (
          <Card theme={theme} style={{ borderColor: colors.statusWarning }}>
            <Text style={{ color: colors.foreground, fontSize: 13 }}>
              {t("usage.rangeFallback")}
            </Text>
          </Card>
        ) : null}
        {!ok.entriesComplete ? (
          <Card theme={theme} style={{ borderColor: colors.statusWarning }}>
            <Text style={{ color: colors.foreground, fontSize: 13 }}>
              {t("usage.partialNotice", { count: ok.entriesCovered })}
            </Text>
          </Card>
        ) : null}
        {overview}
        {hasUsage ? (
          <>
            <DistributionCard
              theme={theme}
              data={ok}
              metric={metric}
              onMetricChange={setMetric}
              modelColor={modelColor}
            />
            <DailyCard theme={theme} data={ok} />
            <ModelTable theme={theme} data={ok} />
            <EntriesCard theme={theme} data={ok} />
          </>
        ) : (
          <Card theme={theme}>
            <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600" }}>
              {t("usage.emptyTitle")}
            </Text>
            <Text style={{ color: colors.foregroundMuted, fontSize: 13 }}>
              {t("usage.emptyHint")}
            </Text>
          </Card>
        )}
        <Text style={{ color: colors.foregroundMuted, fontSize: 11, lineHeight: 16 }}>
          {t("usage.costNote")} {t("usage.footer")}
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.surface0 }}
      contentContainerStyle={{
        padding: layout.compact ? 16 : 20,
        gap: 16,
        paddingBottom: 48,
      }}
    >
      <View style={{ gap: 4 }}>
        <Text style={{ color: colors.foreground, fontSize: 22, fontWeight: "700" }}>
          {t("usage.title")}
        </Text>
        <Text style={{ color: colors.foregroundMuted, fontSize: 13 }}>{subtitle}</Text>
      </View>
      {accounts !== null && accounts.length > 0 ? (
        <View style={{ gap: 10 }}>
          {controls}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {accounts.map((account, index) => (
              <Pill
                key={account.id}
                theme={theme}
                label={account.label || t("settings.unnamed", { number: index + 1 })}
                active={account.id === accountId}
                onPress={() => setAccountId(account.id)}
              />
            ))}
          </View>
        </View>
      ) : (
        controls
      )}
      {body}
    </ScrollView>
  );
}
