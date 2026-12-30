import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useTranslation } from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import type { UsageModelMetric, UsageRecordsSuccess } from "../shared/records";
import { formatCompact, formatEntryDateTime, formatUsd } from "../shared/format";
import { messages } from "./messages";
import { otherSeries, type SeriesColor } from "./usage-charts";
import { Card, SectionTitle, TypeBadge, fontPx } from "./usage-ui";

const MAX_TABLE_MODELS = 100;
const ENTRY_PAGE_SIZE = 40;

export function ModelTable({
  theme,
  data,
  modelColor,
}: {
  theme: PluginTheme;
  data: UsageRecordsSuccess;
  modelColor: Map<string, SeriesColor>;
}) {
  const { t } = useTranslation(messages);
  const colors = theme.colors;
  const other = otherSeries(theme);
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
      width: 190,
      align: "left",
      value: (model) => model.model || t("usage.unknownModel"),
    },
    {
      key: "requests",
      label: t("usage.colRequests"),
      width: 64,
      align: "right",
      value: (model) => formatCompact(model.requests),
    },
    {
      key: "input",
      label: t("usage.colInput"),
      width: 76,
      align: "right",
      value: (model) => formatCompact(model.inputTokens),
    },
    {
      key: "output",
      label: t("usage.colOutput"),
      width: 76,
      align: "right",
      value: (model) => formatCompact(model.outputTokens),
    },
    {
      key: "cacheRead",
      label: t("usage.colCacheRead"),
      width: 84,
      align: "right",
      value: (model) => formatCompact(model.cacheReadTokens),
    },
    {
      key: "total",
      label: t("usage.colTotal"),
      width: 90,
      align: "right",
      value: (model) => formatCompact(model.totalTokens),
    },
    {
      key: "cost",
      label: t("usage.colCost"),
      width: 76,
      align: "right",
      value: (model) => formatUsd(model.costUsd),
    },
  ];
  const rows = data.models.slice(0, MAX_TABLE_MODELS);

  return (
    <Card theme={theme} style={{ paddingHorizontal: 0, gap: 6 }}>
      <View style={{ paddingHorizontal: 12 }}>
        <SectionTitle
          theme={theme}
          title={t("usage.modelTableTitle")}
          hint={t("usage.modelTableHint")}
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ paddingHorizontal: 12 }}>
          <View style={{ flexDirection: "row", paddingBottom: 6 }}>
            {columns.map((column) => (
              <Text
                key={column.key}
                style={{
                  width: column.width,
                  textAlign: column.align,
                  color: colors.foregroundMuted,
                  fontSize: fontPx(theme, 10),
                  fontWeight: "700",
                  letterSpacing: 0.3,
                  textTransform: "uppercase",
                }}
              >
                {column.label}
              </Text>
            ))}
          </View>
          {rows.map((model) => (
            <View
              key={model.model || "__unknown"}
              style={{
                flexDirection: "row",
                alignItems: "center",
                borderTopWidth: 1,
                borderTopColor: colors.border,
                paddingVertical: 6,
              }}
            >
              {columns.map((column) =>
                column.key === "model" ? (
                  <View
                    key={column.key}
                    style={{
                      width: column.width,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <View
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 2,
                        backgroundColor: (modelColor.get(model.model) ?? other).color,
                        opacity: (modelColor.get(model.model) ?? other).opacity,
                        flexShrink: 0,
                      }}
                    />
                    <Text
                      numberOfLines={1}
                      style={{
                        flex: 1,
                        color: colors.foreground,
                        fontSize: fontPx(theme, 12),
                        fontWeight: "600",
                      }}
                    >
                      {column.value(model)}
                    </Text>
                  </View>
                ) : (
                  <Text
                    key={column.key}
                    numberOfLines={1}
                    style={{
                      width: column.width,
                      textAlign: column.align,
                      color: colors.foregroundMuted,
                      fontSize: fontPx(theme, 12),
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {column.value(model)}
                  </Text>
                ),
              )}
            </View>
          ))}
        </View>
      </ScrollView>
      {data.models.length > MAX_TABLE_MODELS ? (
        <Text
          style={{
            color: colors.foregroundMuted,
            fontSize: fontPx(theme, 11),
            paddingHorizontal: 12,
            paddingBottom: 6,
          }}
        >
          {t("usage.modelTableTruncated", {
            shown: rows.length,
            total: data.models.length,
          })}
        </Text>
      ) : null}
    </Card>
  );
}

export function EntriesCard({
  theme,
  data,
  modelColor,
  loadMoreRef,
}: {
  theme: PluginTheme;
  data: UsageRecordsSuccess;
  modelColor: Map<string, SeriesColor>;
  loadMoreRef: { current: (() => void) | null };
}) {
  const { t } = useTranslation(messages);
  const colors = theme.colors;
  const other = otherSeries(theme);
  const [visible, setVisible] = useState(ENTRY_PAGE_SIZE);

  useEffect(() => {
    loadMoreRef.current = () => {
      setVisible((count) => Math.min(data.entries.length, count + ENTRY_PAGE_SIZE));
    };
    return () => {
      loadMoreRef.current = null;
    };
  }, [data.entries.length, loadMoreRef]);

  const entries = data.entries.slice(0, visible);
  const hasMore = visible < data.entries.length;

  return (
    <Card theme={theme} style={{ paddingHorizontal: 0, gap: 4 }}>
      <View style={{ paddingHorizontal: 12 }}>
        <SectionTitle
          theme={theme}
          title={t("usage.entriesTitle")}
          hint={
            data.entries.length > 0
              ? t("usage.entriesHint", {
                  shown: entries.length,
                  covered: data.entriesCovered,
                })
              : undefined
          }
        />
      </View>
      {data.entries.length === 0 ? (
        <Text
          style={{
            color: colors.foregroundMuted,
            fontSize: fontPx(theme, 12),
            paddingHorizontal: 12,
            paddingVertical: 6,
          }}
        >
          {t("usage.entriesEmpty")}
        </Text>
      ) : (
        <View style={{ paddingHorizontal: 12, marginTop: 2 }}>
          {entries.map((entry) => (
            <View
              key={entry.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingVertical: 7,
                borderTopWidth: 1,
                borderTopColor: colors.border,
              }}
            >
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  backgroundColor: (entry.model
                    ? (modelColor.get(entry.model) ?? other)
                    : other
                  ).color,
                  opacity: (entry.model
                    ? (modelColor.get(entry.model) ?? other)
                    : other
                  ).opacity,
                  flexShrink: 0,
                }}
              />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      color: colors.foreground,
                      fontSize: fontPx(theme, 12),
                      fontWeight: "600",
                    }}
                  >
                    {entry.model ?? t("usage.unknownModel")}
                  </Text>
                  {entry.apiKeyName ? (
                    <Text
                      numberOfLines={1}
                      style={{
                        color: colors.foregroundMuted,
                        fontSize: fontPx(theme, 10),
                        maxWidth: 140,
                      }}
                    >
                      {entry.apiKeyName}
                    </Text>
                  ) : null}
                </View>
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Text
                    style={{
                      color: colors.foregroundMuted,
                      fontSize: fontPx(theme, 11),
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {formatEntryDateTime(entry.createdAt, data.timeZone)}
                  </Text>
                  <Text
                    style={{
                      color: colors.foregroundMuted,
                      fontSize: fontPx(theme, 11),
                      fontVariant: ["tabular-nums"],
                    }}
                  >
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
                </View>
              </View>
              <Text
                style={{
                  color: colors.foreground,
                  fontSize: fontPx(theme, 12),
                  fontWeight: "600",
                  fontVariant: ["tabular-nums"],
                  minWidth: 64,
                  textAlign: "right",
                }}
              >
                {formatUsd(entry.costUsd)}
              </Text>
            </View>
          ))}
        </View>
      )}
      {hasMore ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 5,
            paddingTop: 4,
            paddingBottom: 2,
          }}
        >
          <Icon name="ChevronDown" size={12} color={colors.foregroundMuted} />
          <Text style={{ color: colors.foregroundMuted, fontSize: fontPx(theme, 11) }}>
            {t("usage.entriesScrollMore")}
          </Text>
        </View>
      ) : data.entries.length > 0 && data.entriesCovered > data.entries.length ? (
        <Text
          style={{
            color: colors.foregroundMuted,
            fontSize: fontPx(theme, 11),
            textAlign: "center",
            paddingTop: 4,
            paddingBottom: 2,
          }}
        >
          {t("usage.entriesLatestOnly", {
            shown: data.entries.length,
            covered: data.entriesCovered,
          })}
        </Text>
      ) : data.entries.length > ENTRY_PAGE_SIZE ? (
        <Text
          style={{
            color: colors.foregroundMuted,
            fontSize: fontPx(theme, 11),
            textAlign: "center",
            paddingTop: 4,
            paddingBottom: 2,
          }}
        >
          {t("usage.entriesAllLoaded")}
        </Text>
      ) : null}
    </Card>
  );
}
