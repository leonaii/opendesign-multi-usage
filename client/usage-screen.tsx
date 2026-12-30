import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import type { PluginClientContext, PluginScreenProps } from "@getpaseo/plugin/client";
import { useTranslation } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type {
  UsageAccountOption,
  UsageRange,
  UsageRecordsOutput,
  UsageRecordsSuccess,
} from "../shared/records";
import { usageAccountsRpc, usageRecordsRpc } from "../shared/records";
import { formatClockTime, formatCompact, formatUsd } from "../shared/format";
import { messages } from "./messages";
import { DailyCard, DistributionCard, modelColorMap, type MetricKey } from "./usage-charts";
import { EntriesCard, ModelTable } from "./usage-lists";
import {
  AccountChip,
  ActionButton,
  Banner,
  LoadingCard,
  SegmentButton,
  Segmented,
  StatCard,
  StateCard,
  StatusChip,
  fontPx,
} from "./usage-ui";

export interface UsageScreenProps extends PluginScreenProps {
  client: PluginClientContext;
}

type UsageRecordsError = Extract<UsageRecordsOutput, { status: "error" }>;

const CLIENT_CACHE_LIMIT = 8;
const clientUsageCache = new Map<string, UsageRecordsSuccess>();

function usageCacheKey(accountId: string, fingerprint: string, range: UsageRange): string {
  return `${accountId}:${fingerprint}:${range}`;
}

function peekCachedUsage(key: string): UsageRecordsSuccess | null {
  return clientUsageCache.get(key) ?? null;
}

function readCachedUsage(key: string): UsageRecordsSuccess | null {
  const value = clientUsageCache.get(key);
  if (!value) return null;
  clientUsageCache.delete(key);
  clientUsageCache.set(key, value);
  return value;
}

function writeCachedUsage(key: string, output: UsageRecordsOutput): void {
  if (output.status !== "ok") return;
  clientUsageCache.delete(key);
  clientUsageCache.set(key, output);
  while (clientUsageCache.size > CLIENT_CACHE_LIMIT) {
    const oldest = clientUsageCache.keys().next().value;
    if (oldest === undefined) break;
    clientUsageCache.delete(oldest);
  }
}

function errorIcon(code: UsageRecordsError["code"]): string {
  switch (code) {
    case "unauthorized":
    case "no_accounts":
      return "KeyRound";
    case "forbidden":
      return "ShieldAlert";
    case "network":
    case "http":
      return "WifiOff";
    case "settings_invalid":
    case "account_missing":
      return "Settings";
    default:
      return "AlertTriangle";
  }
}

export function UsageScreen({ theme, client, layout }: UsageScreenProps) {
  const { t } = useTranslation(messages);
  const colors = theme.colors;
  const [accounts, setAccounts] = useState<UsageAccountOption[] | null>(null);
  const [accountsFailed, setAccountsFailed] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [range, setRange] = useState<UsageRange>("7");
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [resultEntry, setResultEntry] = useState<{
    key: string;
    output: UsageRecordsOutput;
  } | null>(null);
  const [refreshError, setRefreshError] = useState<UsageRecordsError | null>(null);
  const [metric, setMetric] = useState<MetricKey>("total");
  const requestSeq = useRef(0);
  const lastScrollLoad = useRef(0);
  const loadMoreRef = useRef<(() => void) | null>(null);
  const selectedAccount = accounts?.find((account) => account.id === accountId) ?? null;
  const accountFingerprint = selectedAccount?.fingerprint ?? "";
  const requestKey = selectedAccount
    ? usageCacheKey(selectedAccount.id, accountFingerprint, range)
    : "";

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
    if (!accountId || !accountFingerprint) {
      requestSeq.current += 1;
      setResultEntry(null);
      setRefreshing(false);
      setRefreshError(null);
      return;
    }
    const key = usageCacheKey(accountId, accountFingerprint, range);
    const seq = ++requestSeq.current;
    let active = true;
    setRefreshError(null);
    const cached = readCachedUsage(key);
    if (cached) setResultEntry({ key, output: cached });
    setRefreshing(true);

    const apply = (output: UsageRecordsOutput) => {
      if (!active || seq !== requestSeq.current) return;
      if (output.status === "ok") {
        writeCachedUsage(key, output);
        setResultEntry({ key, output });
        setRefreshError(null);
        return;
      }
      if (readCachedUsage(key)) {
        setRefreshError(output);
      } else {
        setResultEntry({ key, output });
      }
    };

    void (async () => {
      try {
        if (cached) {
          const next = await client.rpc(usageRecordsRpc, {
            accountId,
            range,
            refresh: true,
          });
          apply(next);
          return;
        }
        const first = await client.rpc(usageRecordsRpc, {
          accountId,
          range,
          refresh: false,
        });
        if (!active || seq !== requestSeq.current) return;
        if (first.status !== "ok") {
          apply(first);
          return;
        }
        writeCachedUsage(key, first);
        setResultEntry({ key, output: first });
        if (!first.fromCache) return;
        const next = await client.rpc(usageRecordsRpc, {
          accountId,
          range,
          refresh: true,
        });
        apply(next);
      } catch {
        if (!active || seq !== requestSeq.current) return;
        const failure: UsageRecordsError = { status: "error", code: "network" };
        if (readCachedUsage(key)) setRefreshError(failure);
        else setResultEntry({ key, output: failure });
      } finally {
        if (active && seq === requestSeq.current) setRefreshing(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [client, accountId, accountFingerprint, range, reloadKey]);

  const result =
    resultEntry && resultEntry.key === requestKey
      ? resultEntry.output
      : requestKey
        ? peekCachedUsage(requestKey)
        : null;
  const ok = result?.status === "ok" ? result : null;
  const modelColor = useMemo(() => modelColorMap(theme, ok ? ok.models : []), [ok, theme]);

  const openSettings = () => client.openSettings("accounts");
  const describeError = (error: UsageRecordsError): string => {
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

  let statusChip: ReactNode = null;
  if (accounts !== null && accounts.length > 0 && accountId) {
    if (refreshing) {
      statusChip = (
        <StatusChip theme={theme} tone="accent" busy label={t("usage.updating")} />
      );
    } else if (refreshError) {
      statusChip = (
        <StatusChip theme={theme} tone="warning" label={t("usage.statusStale")} />
      );
    } else if (ok && !ok.entriesComplete) {
      statusChip = (
        <StatusChip theme={theme} tone="warning" label={t("usage.statusPartial")} />
      );
    } else if (ok) {
      statusChip = (
        <StatusChip theme={theme} tone="success" label={t("usage.statusLive")} />
      );
    }
  }

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    if (layoutMeasurement.height + contentOffset.y < contentSize.height - 220) return;
    const now = Date.now();
    if (now - lastScrollLoad.current < 180) return;
    lastScrollLoad.current = now;
    loadMoreRef.current?.();
  };

  let body: ReactNode;
  if (accounts === null && !accountsFailed) {
    body = <LoadingCard theme={theme} label={t("usage.loading")} />;
  } else if (accounts === null) {
    body = (
      <StateCard
        theme={theme}
        tone="danger"
        icon="AlertTriangle"
        title={t("usage.settingsErrorTitle")}
        hint={t("usage.settingsErrorHint")}
      >
        <ActionButton
          theme={theme}
          label={t("common.retry")}
          icon="RefreshCw"
          onPress={() => setReloadKey((key) => key + 1)}
        />
        <ActionButton theme={theme} label={t("usage.openSettings")} onPress={openSettings} />
      </StateCard>
    );
  } else if (accounts.length === 0) {
    body = (
      <StateCard
        theme={theme}
        tone="accent"
        icon="KeyRound"
        title={t("usage.noAccountsTitle")}
        hint={t("usage.noAccountsHint")}
      >
        <ActionButton
          theme={theme}
          label={t("usage.openSettings")}
          onPress={openSettings}
          primary
        />
      </StateCard>
    );
  } else if (result?.status === "error") {
    body = (
      <StateCard
        theme={theme}
        tone="danger"
        icon={errorIcon(result.code)}
        title={t("usage.errorTitle")}
        hint={describeError(result)}
      >
        <ActionButton
          theme={theme}
          label={t("common.retry")}
          icon="RefreshCw"
          onPress={() => setReloadKey((key) => key + 1)}
          primary
        />
        {result.code === "unauthorized" ||
        result.code === "no_accounts" ||
        result.code === "account_missing" ||
        result.code === "settings_invalid" ? (
          <ActionButton theme={theme} label={t("usage.openSettings")} onPress={openSettings} />
        ) : null}
      </StateCard>
    );
  } else if (!ok) {
    body = <LoadingCard theme={theme} label={t("usage.loading")} />;
  } else {
    const summary = ok.summary;
    const hasUsage = summary.totalRequests > 0 || ok.models.length > 0;
    const overview = (
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <StatCard
          theme={theme}
          label={t("usage.summaryRequests")}
          value={formatCompact(summary.totalRequests)}
        />
        <StatCard
          theme={theme}
          label={t("usage.summaryTotalTokens")}
          value={formatCompact(summary.totalTokens)}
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
      <View style={{ gap: 10 }}>
        {ok.effectiveRange !== ok.requestedRange ? (
          <Banner theme={theme} tone="warning" icon="Clock">
            <Text style={{ color: colors.foreground, fontSize: fontPx(theme, 12) }}>
              {t("usage.rangeFallback")}
            </Text>
          </Banner>
        ) : null}
        {!ok.entriesComplete ? (
          <Banner theme={theme} tone="warning" icon="AlertTriangle">
            <Text style={{ color: colors.foreground, fontSize: fontPx(theme, 12) }}>
              {t("usage.partialNotice", { count: ok.entriesCovered })}
            </Text>
          </Banner>
        ) : null}
        {refreshError ? (
          <Banner theme={theme} tone="warning" icon="WifiOff">
            <Text style={{ color: colors.foreground, fontSize: fontPx(theme, 12), lineHeight: fontPx(theme, 17) }}>
              {t("usage.refreshFailed", {
                time: formatClockTime(new Date(ok.generatedAt), ok.timeZone),
              })}{" "}
              {describeError(refreshError)}
            </Text>
            <View style={{ flexDirection: "row" }}>
              <ActionButton
                theme={theme}
                label={t("common.retry")}
                icon="RefreshCw"
                onPress={() => setReloadKey((key) => key + 1)}
              />
            </View>
          </Banner>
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
            <ModelTable theme={theme} data={ok} modelColor={modelColor} />
            <EntriesCard
              theme={theme}
              data={ok}
              modelColor={modelColor}
              loadMoreRef={loadMoreRef}
            />
          </>
        ) : (
          <StateCard
            theme={theme}
            tone="muted"
            icon="Inbox"
            title={t("usage.emptyTitle")}
            hint={t("usage.emptyHint")}
          />
        )}
        <Text style={{ color: colors.foregroundMuted, fontSize: fontPx(theme, 10), lineHeight: fontPx(theme, 15) }}>
          {t("usage.costNote")} {t("usage.footer")}
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.surface0 }}
      contentContainerStyle={{
        padding: layout.compact ? 14 : 18,
        gap: 10,
        paddingBottom: 40,
      }}
      onScroll={handleScroll}
      scrollEventThrottle={120}
    >
      <View style={{ gap: 8 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <View style={{ gap: 3, flexShrink: 1, minWidth: 200 }}>
            <Text
              style={{
                color: colors.foreground,
                fontSize: fontPx(theme, 20),
                fontWeight: "700",
                letterSpacing: -0.2,
              }}
            >
              {t("usage.title")}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <Text style={{ color: colors.foregroundMuted, fontSize: fontPx(theme, 12) }}>{subtitle}</Text>
              {statusChip}
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Segmented theme={theme}>
              <SegmentButton
                theme={theme}
                label={t("usage.range7")}
                active={range === "7"}
                onPress={() => setRange("7")}
              />
              <SegmentButton
                theme={theme}
                label={t("usage.range30")}
                active={range === "30"}
                onPress={() => setRange("30")}
              />
            </Segmented>
            <ActionButton
              theme={theme}
              label={t("usage.refresh")}
              icon="RefreshCw"
              onPress={() => setReloadKey((key) => key + 1)}
              busy={refreshing}
              disabled={!accountId}
            />
          </View>
        </View>
        {accounts !== null && accounts.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {accounts.map((account, index) => (
              <AccountChip
                key={account.id}
                theme={theme}
                label={account.label || t("settings.unnamed", { number: index + 1 })}
                active={account.id === accountId}
                onPress={() => setAccountId(account.id)}
              />
            ))}
          </View>
        ) : null}
      </View>
      {body}
    </ScrollView>
  );
}
