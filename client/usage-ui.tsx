import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";

export type ChipTone = "success" | "warning" | "danger" | "accent" | "muted";

/** Scale a design-pixel size from the host's font-size setting, with a fallback for older apps. */
export function fontPx(theme: PluginTheme, px: number): number {
  const sm = theme.fontSize?.sm;
  return sm === undefined ? px : Math.max(9, Math.round((sm * px) / 12));
}

export function toneColor(theme: PluginTheme, tone: ChipTone): string {
  switch (tone) {
    case "success":
      return theme.colors.statusSuccess;
    case "warning":
      return theme.colors.statusWarning;
    case "danger":
      return theme.colors.statusDanger;
    case "accent":
      return theme.colors.accent;
    default:
      return theme.colors.foregroundMuted;
  }
}

export function Card({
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
          borderRadius: 10,
          padding: 12,
          gap: 8,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Segmented({ theme, children }: { theme: PluginTheme; children: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        padding: 2,
        gap: 2,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface2,
      }}
    >
      {children}
    </View>
  );
}

export function SegmentButton({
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
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 6,
        backgroundColor: active ? theme.colors.accent : "transparent",
        opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
      })}
    >
      <Text
        style={{
          color: active ? theme.colors.accentForeground : theme.colors.foregroundMuted,
          fontSize: fontPx(theme, 11),
          fontWeight: "600",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function AccountChip({
  theme,
  label,
  active,
  onPress,
}: {
  theme: PluginTheme;
  label: string;
  active: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 7,
        borderWidth: 1,
        borderColor: active ? theme.colors.accent : theme.colors.border,
        backgroundColor: active ? theme.colors.surface2 : "transparent",
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: active ? theme.colors.statusSuccess : theme.colors.foregroundMuted,
        }}
      />
      <Text
        style={{
          color: active ? theme.colors.foreground : theme.colors.foregroundMuted,
          fontSize: fontPx(theme, 12),
          fontWeight: active ? "600" : "500",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function ActionButton({
  theme,
  label,
  onPress,
  primary,
  icon,
  busy,
  disabled,
}: {
  theme: PluginTheme;
  label: string;
  onPress(): void;
  primary?: boolean;
  icon?: string;
  busy?: boolean;
  disabled?: boolean;
}) {
  const color = primary ? theme.colors.accentForeground : theme.colors.foreground;
  const muted = primary ? theme.colors.accentForeground : theme.colors.foregroundMuted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      disabled={!!disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 5,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 7,
        borderWidth: primary ? 0 : 1,
        borderColor: theme.colors.border,
        backgroundColor: primary ? theme.colors.accent : theme.colors.surface2,
        opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
      })}
    >
      {busy ? (
        <ActivityIndicator size="small" color={muted} />
      ) : icon ? (
        <Icon name={icon} size={13} color={color} />
      ) : null}
      <Text style={{ color, fontSize: fontPx(theme, 12), fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export function StatusChip({
  theme,
  label,
  tone,
  busy,
}: {
  theme: PluginTheme;
  label: string;
  tone: ChipTone;
  busy?: boolean;
}) {
  const color = toneColor(theme, tone);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: color,
        backgroundColor: theme.colors.surface1,
      }}
    >
      {busy ? (
        <ActivityIndicator size="small" color={color} />
      ) : (
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
      )}
      <Text style={{ color, fontSize: fontPx(theme, 10), fontWeight: "600" }}>{label}</Text>
    </View>
  );
}

export function StatCard({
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
        flexBasis: 128,
        minWidth: 118,
        backgroundColor: theme.colors.surface1,
        borderColor: theme.colors.border,
        borderWidth: 1,
        borderRadius: 9,
        paddingHorizontal: 10,
        paddingVertical: 9,
        gap: 2,
      }}
    >
      <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: fontPx(theme, 11) }}>
        {label}
      </Text>
      <Text
        numberOfLines={1}
        style={{
          color: theme.colors.foreground,
          fontSize: fontPx(theme, 18),
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
        }}
      >
        {value}
      </Text>
      {hint ? (
        <Text numberOfLines={2} style={{ color: theme.colors.foregroundMuted, fontSize: fontPx(theme, 10) }}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function SectionTitle({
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
        gap: 8,
      }}
    >
      <View style={{ gap: 1, flexShrink: 1 }}>
        <Text
          style={{
            color: theme.colors.foreground,
            fontSize: fontPx(theme, 13),
            fontWeight: "700",
            letterSpacing: 0.2,
          }}
        >
          {title}
        </Text>
        {hint ? (
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: fontPx(theme, 11) }}>{hint}</Text>
        ) : null}
      </View>
      {right ?? null}
    </View>
  );
}

export function Banner({
  theme,
  tone,
  icon,
  children,
}: {
  theme: PluginTheme;
  tone: ChipTone;
  icon: string;
  children: ReactNode;
}) {
  const color = toneColor(theme, tone);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 8,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderLeftWidth: 3,
        borderLeftColor: color,
        backgroundColor: theme.colors.surface1,
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 8,
      }}
    >
      <Icon name={icon} size={14} color={color} />
      <View style={{ flex: 1, gap: 4 }}>{children}</View>
    </View>
  );
}

export function LoadingCard({ theme, label }: { theme: PluginTheme; label: string }) {
  return (
    <Card theme={theme}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: fontPx(theme, 12) }}>{label}</Text>
      </View>
    </Card>
  );
}

export function StateCard({
  theme,
  tone,
  icon,
  title,
  hint,
  children,
}: {
  theme: PluginTheme;
  tone: ChipTone;
  icon: string;
  title: string;
  hint: string;
  children?: ReactNode;
}) {
  const color = toneColor(theme, tone);
  return (
    <Card theme={theme} style={{ borderLeftWidth: 3, borderLeftColor: color, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.colors.surface2,
          }}
        >
          <Icon name={icon} size={15} color={color} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ color: theme.colors.foreground, fontSize: fontPx(theme, 14), fontWeight: "700" }}>
            {title}
          </Text>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: fontPx(theme, 12), lineHeight: fontPx(theme, 17) }}>
            {hint}
          </Text>
        </View>
      </View>
      {children ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{children}</View>
      ) : null}
    </Card>
  );
}

export function TypeBadge({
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
        borderRadius: 5,
        paddingHorizontal: 6,
        paddingVertical: 1,
      }}
    >
      <Text style={{ color, fontSize: fontPx(theme, 9), fontWeight: "600" }}>{label}</Text>
    </View>
  );
}
