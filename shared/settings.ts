import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const MAX_COOKIE_LENGTH = 8192;

/** Strip an optional "Cookie:" header prefix and surrounding whitespace. */
export function normalizeCookie(raw: string): string {
  return raw
    .trim()
    .replace(/^cookie\s*:\s*/i, "")
    .trim();
}

/** True when the text holds a single cookie header line that fits our limits. */
export function cookieProblem(raw: string): "required" | "too_long" | "multiline" | null {
  const cookie = normalizeCookie(raw);
  if (!cookie) return "required";
  if (cookie.length > MAX_COOKIE_LENGTH) return "too_long";
  if (/[\r\n]/.test(cookie)) return "multiline";
  return null;
}

const cookieSchema = z
  .string()
  .transform(normalizeCookie)
  .refine((value) => value.length > 0, "Cookie is required")
  .refine((value) => value.length <= MAX_COOKIE_LENGTH, "Cookie is too long")
  .refine((value) => !/[\r\n]/.test(value), "Cookie must be a single header line");

const accountSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  label: z.string().trim().max(80).default(""),
  cookie: cookieSchema,
});

const schema = z.object({
  accounts: z.array(accountSchema).max(20).default([]),
}).superRefine((values, context) => {
  const ids = new Set<string>();
  for (const [index, account] of values.accounts.entries()) {
    if (ids.has(account.id)) {
      context.addIssue({
        code: "custom",
        message: "Duplicate account id",
        path: ["accounts", index, "id"],
      });
    }
    ids.add(account.id);
  }
});

export const accountsSettings = defineSettings({
  id: "accounts",
  scope: "host",
  version: 1,
  schema,
});

export type AccountsSettings = z.infer<typeof accountsSettings.schema>;
