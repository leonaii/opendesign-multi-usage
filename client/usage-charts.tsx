import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useTranslation } from "@getpaseo/plugin/client";
import type {
  UsageMetric,
  UsageModelMetric,
  UsageRecordsSuccess,
} from "../shared/records";
import { formatCompact, formatPercent, formatShortDate, formatUsd } from "../shared/format";
import { messages } from "./messages";
import { Card, SectionTitle, Segmented, SegmentButton, fontPx } from "./usage-ui";

export type MetricKey = "total" | "input" | "output" | "cache";

export const METRIC_KEYS: readonly MetricKey[] = ["total", "input", "output", "cache"];

export const METRIC_LABEL_KEYS = {
  total: "usage.metricTotal",
  input: "usage.metricInput",
  output: "usage.metricOutput",
  cache: "usage.metricCache",
} as const;

export type SeriesColor = { color: string; opacity: number };

/** Chart series use only host theme tokens so light, dark and custom themes stay readable. */
export function modelPalette(theme: PluginTheme): SeriesColor[] {
  return [
    { color: theme.colors.accent, opacity: 1 },
    { color: theme.colors.statusSuccess, opacity: 1 },
    { color: theme.colors.statusWarning, opacity: 1 },
    { color: theme.colors.statusDanger, opacity: 1 },
    { color: theme.colors.accent, opacity: 0.55 },
    { color: theme.colors.statusSuccess, opacity: 0.55 },
    { color: theme.colors.statusWarning, opacity: 0.55 },
  ];
}

export function otherSeries(theme: PluginTheme): SeriesColor {
  return { color: theme.colors.foregroundMuted, opacity: 0.8 };
}

const MAX_CHART_SERIES = 7;
const CHART_HEIGHT = 148;
const DAILY_HEIGHT = 112;

type MetricSource = Pick<
  UsageMetric,
  "inputTokens" | "outputTokens" | "cacheReadTokens" | "cacheWriteTokens" | "totalTokens"
>;

export function metricValue(metric: MetricSource, key: MetricKey): number {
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

export function sumMetrics(rows: UsageMetric[]): UsageMetric {
  const total: UsageMetric = {
    requests: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    totalTokens: 0,
    costUsd: 0,
  };
  for (const row of rows) {
    total.requests += row.requests;
    total.inputTokens += row.inputTokens;
    total.outputTokens += row.outputTokens;
    total.cacheReadTokens += row.cacheReadTokens;
    total.cacheWriteTokens += row.cacheWriteTokens;
    total.totalTokens += row.totalTokens;
    total.costUsd += row.costUsd;
  }
  return total;
}

function GridLines({ color, height }: { color: string; height: number }) {
  return (
    <>
      {[0.25, 0.5, 0.75].map((ratio) => (
        <View
          key={ratio}
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: height * ratio,
            height: 1,
            backgroundColor: color,
            opacity: 0.65,
          }}
        />
      ))}
    </>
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
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: fontPx(theme, 10),
            fontVariant: ["tabular-nums"],
          }}
        >
          {formatShortDate(date)}
        </Text>
      ))}
    </View>
  );
}

type LegendRow = { key: string; label: string; metric: UsageMetric; series: SeriesColor };

export function DistributionCard({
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
  modelColor: Map<string, SeriesColor>;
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
  const top = ordered.slice(0, MAX_CHART_SERIES);
  const rest = ordered.slice(MAX_CHART_SERIES);
  const topSet = useMemo(() => new Set(top.map((model) => model.model)), [top]);
  const palette = useMemo(() => modelPalette(theme), [theme]);
  const other = useMemo(() => otherSeries(theme), [theme]);
  const legendRows = useMemo(() => {
    const rows: LegendRow[] = top.map((model) => ({
      key: model.model || "__unknown",
      label: model.model || t("usage.unknownModel"),
      metric: model,
      series: modelColor.get(model.model) ?? palette[0]!,
    }));
    if (rest.length > 0) {
      rows.push({
        key: "__other",
        label: t("usage.otherModels"),
        metric: sumMetrics(rest),
        series: other,
      });
    }
    return rows;
  }, [modelColor, other, palette, rest, t, top]);

  const stackMax = Math.max(1, ...data.days.map((day) => metricValue(day, metric)));
  const legendTotal = legendRows.reduce(
    (sum, row) => sum + metricValue(row.metric, metric),
    0,
  );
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
          <Segmented theme={theme}>
            {METRIC_KEYS.map((key) => (
              <SegmentButton
                key={key}
                theme={theme}
                label={t(METRIC_LABEL_KEYS[key])}
                active={metric === key}
                onPress={() => onMetricChange(key)}
              />
            ))}
          </Segmented>
        }
      />
      <View style={{ height: CHART_HEIGHT, position: "relative", marginTop: 2 }}>
        <GridLines color={colors.border} height={CHART_HEIGHT} />
        <View
          style={{
            height: CHART_HEIGHT,
            flexDirection: "row",
            alignItems: "flex-end",
            gap: 2,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          }}
        >
          {data.days.map((day) => {
            const otherMetric = rest.length
              ? sumMetrics(day.models.filter((row) => !topSet.has(row.model)))
              : null;
            const otherValue = otherMetric ? metricValue(otherMetric, metric) : 0;
            return (
              <View
                key={day.date}
                style={{ flex: 1, height: CHART_HEIGHT, justifyContent: "flex-end" }}
              >
                {top.map((model) => {
                  const item = day.models.find((row) => row.model === model.model);
                  const value = item ? metricValue(item, metric) : 0;
                  if (value <= 0) return null;
                  const series = modelColor.get(model.model) ?? palette[0]!;
                  return (
                    <View
                      key={model.model || "__unknown"}
                      style={{
                        height: (value / stackMax) * CHART_HEIGHT,
                        backgroundColor: series.color,
                        opacity: series.opacity,
                      }}
                    />
                  );
                })}
                {otherValue > 0 ? (
                  <View
                    style={{
                      height: (otherValue / stackMax) * CHART_HEIGHT,
                      backgroundColor: other.color,
                      opacity: other.opacity,
                    }}
                  />
                ) : null}
              </View>
            );
          })}
        </View>
      </View>
      <AxisLabels theme={theme} days={data.days.map((day) => day.date)} />
      <View style={{ gap: 5, marginTop: 2 }}>
        {legendRows.map((row) => {
          const value = metricValue(row.metric, metric);
          return (
            <View
              key={row.key}
              style={{ flexDirection: "row", alignItems: "center", gap: 7 }}
            >
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  backgroundColor: row.series.color,
                  opacity: row.series.opacity,
                }}
              />
              <Text
                numberOfLines={1}
                style={{ flex: 1, color: colors.foreground, fontSize: fontPx(theme, 12) }}
              >
                {row.label}
              </Text>
              <Text
                style={{
                  color: colors.foreground,
                  fontSize: fontPx(theme, 12),
                  fontVariant: ["tabular-nums"],
                }}
              >
                {formatCompact(value)}
              </Text>
              <Text
                style={{
                  color: colors.foregroundMuted,
                  fontSize: fontPx(theme, 11),
                  width: 44,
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

export function DailyCard({
  theme,
  data,
}: {
  theme: PluginTheme;
  data: UsageRecordsSuccess;
}) {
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
      <View style={{ height: DAILY_HEIGHT, position: "relative", marginTop: 2 }}>
        <GridLines color={colors.border} height={DAILY_HEIGHT} />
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
              day.totalTokens > 0
                ? Math.max(3, (day.totalTokens / maxTotal) * (DAILY_HEIGHT - 4))
                : 1;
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
                    opacity: day.totalTokens <= 0 ? 0.18 : selected ? 1 : 0.4,
                  }}
                />
              </Pressable>
            );
          })}
        </View>
      </View>
      <AxisLabels theme={theme} days={data.days.map((day) => day.date)} />
      {selectedDay ? (
        <Text
          style={{
            color: colors.foreground,
            fontSize: fontPx(theme, 11),
            lineHeight: fontPx(theme, 16),
            fontVariant: ["tabular-nums"],
          }}
        >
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

export function modelColorMap(
  theme: PluginTheme,
  models: UsageModelMetric[],
): Map<string, SeriesColor> {
  const palette = modelPalette(theme);
  const map = new Map<string, SeriesColor>();
  models.forEach((model, index) => {
    map.set(model.model, palette[index % palette.length] ?? palette[0]!);
  });
  return map;
}
