import { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  type PluginSurfaceProps,
  type SettingsState,
  useSettings,
  useTranslation,
} from "@getpaseo/plugin/client";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
} from "@getpaseo/plugin/client/ui";
import { accountsSettings, cookieProblem, normalizeCookie } from "../shared/settings";
import { messages } from "./messages";

type ReadySettings = Extract<SettingsState<typeof accountsSettings.schema>, { status: "ready" }>;
type Account = { id: string; label: string; cookie: string };
type EditorState = {
  mode: "add" | "edit";
  id: string;
  label: string;
  cookie: string;
  mountKey: number;
  error: string | null;
};

function createAccountId(): string {
  return `acct_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function AccountsEditor({
  settings,
  theme,
}: {
  settings: ReadySettings;
  theme: PluginSurfaceProps["theme"];
}) {
  const { t } = useTranslation(messages);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const nextMount = useRef(0);

  const styles = useMemo(() => {
    const colors = theme.colors;
    const fontSize = theme.fontSize?.sm ?? 12;
    return {
      message: {
        color: colors.foregroundMuted,
        fontSize,
        marginTop: 8,
        paddingHorizontal: 4,
      },
      error: { color: colors.statusDanger, fontSize, marginTop: 8, paddingHorizontal: 4 },
      pills: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
      pill: {
        borderRadius: 999,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface2,
        paddingHorizontal: 12,
        paddingVertical: 6,
      },
      pillDisabled: { opacity: 0.45 },
      pillDanger: { borderColor: colors.statusDanger },
      pillText: { color: colors.foreground, fontSize, fontWeight: "600" as const },
      pillDangerText: { color: colors.statusDanger },
    };
  }, [theme]);

  const clearFeedback = useCallback(() => {
    setNotice(null);
  }, []);

  const persist = useCallback(
    async (nextAccounts: Account[], successNotice: string): Promise<boolean> => {
      if (settings.status !== "ready" || settings.saving) return false;
      clearFeedback();
      const ok = await settings.save(
        {
          accounts: nextAccounts.map((account) => ({
            id: account.id,
            label: account.label.trim(),
            cookie: normalizeCookie(account.cookie),
          })),
        },
        settings.revision,
      );
      if (!ok) return false;
      setNotice(successNotice);
      void settings.reload();
      return true;
    },
    [clearFeedback, settings],
  );

  const startAdd = useCallback(() => {
    clearFeedback();
    nextMount.current += 1;
    setEditor({
      mode: "add",
      id: createAccountId(),
      label: "",
      cookie: "",
      mountKey: nextMount.current,
      error: null,
    });
  }, [clearFeedback]);

  const startEdit = useCallback(
    (account: Account) => {
      clearFeedback();
      nextMount.current += 1;
      setEditor({
        mode: "edit",
        id: account.id,
        label: account.label,
        cookie: "",
        mountKey: nextMount.current,
        error: null,
      });
    },
    [clearFeedback],
  );

  const updateEditor = useCallback((patch: { label?: string; cookie?: string }) => {
    setEditor((current) => (current ? { ...current, ...patch, error: null } : current));
  }, []);

  const commitEditor = useCallback(async () => {
    if (!editor || settings.status !== "ready") return;
    const existing =
      editor.mode === "edit"
        ? settings.values.accounts.find((account) => account.id === editor.id)
        : undefined;
    const fail = (message: string) => {
      setEditor((current) => (current ? { ...current, error: message } : current));
    };
    if (editor.mode === "edit" && !existing) {
      setEditor(null);
      setNotice(t("settings.errorAccountRemoved"));
      return;
    }
    const label = editor.label.trim();
    if (label.length > 80) return fail(t("settings.errorLabelTooLong"));
    const typedCookie = normalizeCookie(editor.cookie);
    const cookie = typedCookie || (existing ? normalizeCookie(existing.cookie) : "");
    const problem = cookieProblem(cookie);
    if (problem === "required") return fail(t("settings.errorCookieRequired"));
    if (problem === "too_long") return fail(t("settings.errorCookieTooLong"));
    if (problem === "multiline") return fail(t("settings.errorCookieInvalid"));
    const others = settings.values.accounts.filter((account) => account.id !== editor.id);
    if (others.some((account) => normalizeCookie(account.cookie) === cookie)) {
      return fail(t("settings.errorCookieDuplicate"));
    }
    const nextAccount: Account = { id: editor.id, label, cookie };
    const nextAccounts = existing
      ? settings.values.accounts.map((account) =>
          account.id === editor.id ? nextAccount : account,
        )
      : [...settings.values.accounts, nextAccount];
    const ok = await persist(nextAccounts, existing ? t("settings.updated") : t("settings.added"));
    if (ok) setEditor(null);
  }, [editor, persist, settings, t]);

  const removeAccount = useCallback(
    async (id: string) => {
      if (settings.status !== "ready" || settings.saving) return;
      const nextAccounts = settings.values.accounts.filter((account) => account.id !== id);
      const ok = await persist(nextAccounts, t("settings.removed"));
      if (ok) setEditor((current) => (current?.id === id ? null : current));
    },
    [persist, settings, t],
  );

  const busy = settings.saving;
  const saveError = settings.saveError
    ? t("settings.saveFailed", { error: settings.saveError })
    : null;
  const editorError = editor?.error ?? undefined;
  const masked = t("settings.maskZero");

  return (
    <>
      <SettingsSection title={t("settings.helpSection")}>
        <SettingsCard>
          <SettingsRow label={t("settings.helpStep1Label")} hint={t("settings.helpStep1")} />
          <SettingsRow label={t("settings.helpStep2Label")} hint={t("settings.helpStep2")} />
          <SettingsRow label={t("settings.helpStep3Label")} hint={t("settings.helpStep3")} />
          <SettingsRow label={t("settings.helpNoteLabel")} hint={t("settings.helpNote")} />
        </SettingsCard>
      </SettingsSection>

      {editor ? (
        <SettingsSection
          title={editor.mode === "add" ? t("settings.addTitle") : t("settings.editTitle")}
        >
          <SettingsCard>
            <SettingsInput
              key={`label-${editor.mountKey}`}
              label={t("settings.labelLabel")}
              hint={t("settings.labelHint")}
              placeholder={t("settings.labelPlaceholder")}
              initialValue={editor.label}
              onChangeText={(label) => updateEditor({ label })}
              disabled={busy}
            />
            <SettingsInput
              key={`cookie-${editor.mountKey}`}
              label={t("settings.cookieLabel")}
              hint={
                editor.mode === "edit"
                  ? t("settings.cookieEditHint", { masked })
                  : t("settings.cookieAddHint")
              }
              placeholder={
                editor.mode === "edit"
                  ? t("settings.cookiePlaceholderEdit")
                  : t("settings.cookiePlaceholderAdd")
              }
              initialValue={editor.cookie}
              secureTextEntry
              onChangeText={(cookie) => updateEditor({ cookie })}
              disabled={busy}
              error={editorError}
            />
            <SettingsAction
              label={
                editor.mode === "add" ? t("settings.confirmAdd") : t("settings.confirmEdit")
              }
              actionLabel={editor.mode === "add" ? t("common.add") : t("common.save")}
              onPress={() => {
                void commitEditor();
              }}
              disabled={busy}
            />
            <SettingsAction
              label={t("settings.cancelEdit")}
              actionLabel={t("common.cancel")}
              onPress={() => setEditor(null)}
              disabled={busy}
            />
          </SettingsCard>
        </SettingsSection>
      ) : null}

      <SettingsSection title={t("settings.accountsSection")}>
        <SettingsCard>
          {settings.values.accounts.length === 0 ? (
            <SettingsRow label={t("settings.emptyLabel")} hint={t("settings.emptyHint")} />
          ) : null}
          {settings.values.accounts.map((account, index) => (
            <SettingsRow
              key={account.id}
              label={account.label || t("settings.unnamed", { number: index + 1 })}
              hint={masked}
            >
              <View style={styles.pills}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t("common.edit")} ${account.label || index + 1}`}
                  disabled={busy || editor !== null}
                  onPress={() => startEdit(account)}
                  style={[styles.pill, busy || editor !== null ? styles.pillDisabled : null]}
                >
                  <Text style={styles.pillText}>{t("common.edit")}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t("common.remove")} ${account.label || index + 1}`}
                  disabled={busy || editor !== null}
                  onPress={() => {
                    void removeAccount(account.id);
                  }}
                  style={[
                    styles.pill,
                    styles.pillDanger,
                    busy || editor !== null ? styles.pillDisabled : null,
                  ]}
                >
                  <Text style={[styles.pillText, styles.pillDangerText]}>{t("common.remove")}</Text>
                </Pressable>
              </View>
            </SettingsRow>
          ))}
          <SettingsAction
            label={editor ? t("settings.addEditError") : t("settings.emptyHint")}
            actionLabel={t("common.add")}
            onPress={startAdd}
            disabled={busy || editor !== null}
          />
        </SettingsCard>
        {saveError ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {saveError}
          </Text>
        ) : null}
        {notice && !saveError ? <Text style={styles.message}>{notice}</Text> : null}
      </SettingsSection>

      <SettingsSection title={t("settings.dataSection")}>
        <SettingsCard>
          <SettingsRow label={t("settings.dataLabel")} hint={t("settings.dataHint")} />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t("settings.refreshSection")}>
        <SettingsCard>
          <SettingsRow label={t("settings.autoRefreshLabel")} hint={t("settings.autoRefreshHint")} />
          <SettingsRow
            label={t("settings.manualRefreshLabel")}
            hint={t("settings.manualRefreshHint")}
          />
        </SettingsCard>
      </SettingsSection>
    </>
  );
}

export function AccountsSettingsScreen({ theme }: PluginSurfaceProps) {
  const { t } = useTranslation(messages);
  const settings = useSettings(accountsSettings);

  if (settings.status === "loading") {
    return (
      <SettingsSection title={t("settings.title")}>
        <SettingsCard>
          <SettingsRow label={t("settings.loading")} hint={t("settings.loadingHint")} />
        </SettingsCard>
      </SettingsSection>
    );
  }

  if (settings.status === "error" || settings.status === "invalid") {
    const invalid = settings.status === "invalid";
    return (
      <SettingsSection title={t("settings.title")}>
        <SettingsCard>
          <SettingsRow
            label={invalid ? t("settings.invalidTitle") : t("settings.errorTitle")}
            hint={invalid ? t("settings.invalidHint") : t("settings.errorHint")}
            error={settings.error}
          />
          <SettingsAction
            label={t("settings.errorHint")}
            actionLabel={t("common.retry")}
            onPress={() => {
              void settings.reload();
            }}
          />
          {invalid ? (
            <SettingsAction
              label={t("settings.resetConfirmHint")}
              actionLabel={t("common.reset")}
              onPress={() => {
                void settings.reset();
              }}
            />
          ) : null}
        </SettingsCard>
      </SettingsSection>
    );
  }

  return <AccountsEditor settings={settings} theme={theme} />;
}
