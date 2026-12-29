import { describe, expect, it, vi } from "vitest";
import { accountsSettings, normalizeCookie, cookieProblem } from "../shared/settings.js";
import { discoverAccounts, fetchAccountUsage, type SettingsHandle } from "../server/usage.js";

type Account = { id: string; label: string; cookie: string };

function ready(accounts: Account[]): SettingsHandle {
  const state = {
    status: "ready" as const,
    revision: "rev-1",
    values: { accounts },
  };
  return { read: async () => state, subscribe: () => () => {} } as unknown as SettingsHandle;
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const BASE = "https://amr-api.open-design.ai/api";
const WORKSPACE = { workspaceId: "ws_personal", workspaceName: "Personal", workspaceType: "personal" };

function planPayload(overrides: Record<string, unknown> = {}) {
  return {
    workspaceId: "ws_personal",
    eligible: true,
    tier: "pro",
    generatedAt: "2026-11-12T06:00:00Z",
    windows: [
      {
        durationSeconds: 18000,
        resetMode: "activity_triggered",
        usedCredits: "180",
        limitCredits: "1000",
        remainingCredits: "820",
        resetsAt: "2026-11-12T18:00:00Z",
      },
      {
        durationSeconds: 604800,
        resetMode: "anchored_recurring",
        usedCredits: "520",
        limitCredits: "1000",
        remainingCredits: "480",
        resetsAt: "2026-11-19T00:00:00Z",
      },
    ],
    ...overrides,
  };
}

type Call = { url: string; headers: Record<string, string>; redirect?: string };

function mockApi(routes: {
  current?: () => Response;
  plan?: () => Response;
  wallet?: () => Response;
}): { fetchApi: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchApi = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({
      url,
      headers: (init?.headers ?? {}) as Record<string, string>,
      redirect: init?.redirect,
    });
    if (url === `${BASE}/v1/workspaces/current`) {
      return (routes.current ?? (() => json(WORKSPACE)))();
    }
    if (url === `${BASE}/v1/workspaces/ws_personal/billing/coding-plan-usage`) {
      return (routes.plan ?? (() => json(planPayload())))();
    }
    if (url === `${BASE}/v1/workspaces/ws_personal/wallet/balance`) {
      return (routes.wallet ?? (() => json({ balanceUsd: "12.34" })))();
    }
    throw new Error(`unexpected URL ${url}`);
  }) as typeof fetch;
  return { fetchApi, calls };
}

describe("OpenDesign Multi usage source", () => {
  it("lists configured console sessions as accounts without leaking the Cookie", async () => {
    const settings = ready([
      { id: "acct_a", label: "Personal", cookie: "Cookie: session=secret-a" },
      { id: "acct_b", label: "", cookie: "session=secret-b" },
      { id: "acct_c", label: "duplicate", cookie: "session=secret-a" },
    ]);
    const accounts = await discoverAccounts(settings);

    expect(accounts.map((account) => account.label)).toEqual(["Personal", "OpenDesign 2"]);
    expect(accounts[0]?.key).toMatch(/^[a-f0-9]{64}$/);
    expect(accounts[0]?.input).toEqual({
      accountId: "acct_a",
      fingerprint: expect.stringMatching(/^[a-f0-9]{12}$/),
    });
    const serialized = JSON.stringify(accounts);
    expect(serialized).not.toContain("secret-a");
    expect(serialized).not.toContain("secret-b");
  });

  it("maps Design Plan windows and wallet balance from the console API", async () => {
    const settings = ready([{ id: "acct_a", label: "Personal", cookie: "session=secret" }]);
    const { fetchApi, calls } = mockApi({});

    const report = await fetchAccountUsage(settings, { accountId: "acct_a" }, fetchApi);

    expect(calls.map((call) => call.url)).toEqual([
      `${BASE}/v1/workspaces/current`,
      `${BASE}/v1/workspaces/ws_personal/billing/coding-plan-usage`,
      `${BASE}/v1/workspaces/ws_personal/wallet/balance`,
    ]);
    expect(calls[0]?.headers).toMatchObject({ Cookie: "session=secret", Accept: "application/json" });
    expect(calls[0]?.headers["x-vela-workspace-id"]).toBeUndefined();
    expect(calls[1]?.headers["x-vela-workspace-id"]).toBe("ws_personal");
    expect(calls[2]?.headers["x-vela-workspace-id"]).toBe("ws_personal");
    expect(calls.every((call) => call.redirect === "error")).toBe(true);

    expect(report).toMatchObject({
      status: "available",
      planLabel: "Pro",
      observedAt: "2026-11-12T06:00:00.000Z",
    });
    if (report.status !== "available") return;
    expect(report.windows.map((window) => [window.id, window.label, Math.round(window.usedPct ?? -1)])).toEqual([
      ["five_hour", "5-hour", 18],
      ["weekly", "Weekly", 52],
    ]);
    expect(report.windows[0]?.resetsAt).toBe("2026-11-12T18:00:00.000Z");
    expect(report.windows[1]?.resetsAt).toBe("2026-11-19T00:00:00.000Z");
    expect(report.windows[0]?.tone).toBe("ok");
    expect(report.balances).toEqual([
      {
        id: "wallet",
        label: "Wallet balance",
        shortLabel: "wallet",
        remaining: 12.34,
        unit: "usd",
        tone: "ok",
      },
    ]);
    expect(report.details?.map((detail) => [detail.id, detail.value])).toEqual([
      ["five_hour-credits", "180 / 1000"],
      ["weekly-credits", "520 / 1000"],
    ]);
  });

  it("returns rejected when the console session is missing or expired", async () => {
    const settings = ready([{ id: "acct_a", label: "A", cookie: "session=old" }]);

    const workspaceDenied = await fetchAccountUsage(
      settings,
      { accountId: "acct_a" },
      mockApi({ current: () => json({ error: "unauthenticated" }, 401) }).fetchApi,
    );
    expect(workspaceDenied).toEqual({
      status: "unavailable",
      problem: { kind: "rejected", status: 401 },
    });

    const planDenied = await fetchAccountUsage(
      settings,
      { accountId: "acct_a" },
      mockApi({ plan: () => json({ error: "unauthenticated" }, 401) }).fetchApi,
    );
    expect(planDenied).toEqual({
      status: "unavailable",
      problem: { kind: "rejected", status: 401 },
    });
  });

  it("shows wallet balance alone when there is no active Design Plan", async () => {
    const settings = ready([{ id: "acct_a", label: "A", cookie: "session=x" }]);
    const withWallet = await fetchAccountUsage(
      settings,
      { accountId: "acct_a" },
      mockApi({ plan: () => json({ eligible: false, tier: null, windows: [] }) }).fetchApi,
    );
    expect(withWallet).toMatchObject({ status: "available", windows: [] });
    if (withWallet.status === "available") {
      expect(withWallet.planLabel).toBeUndefined();
      expect(withWallet.balances?.[0]?.remaining).toBe(12.34);
    }

    const noWallet = await fetchAccountUsage(
      settings,
      { accountId: "acct_a" },
      mockApi({
        plan: () => json({ eligible: false, windows: [] }),
        wallet: () => json({}, 404),
      }).fetchApi,
    );
    expect(noWallet).toEqual({
      status: "unavailable",
      problem: { kind: "no_quota", detail: "No active OpenDesign Design Plan" },
    });
  });

  it("ignores an unavailable wallet endpoint when plan windows exist", async () => {
    const settings = ready([{ id: "acct_a", label: "A", cookie: "session=x" }]);
    const report = await fetchAccountUsage(
      settings,
      { accountId: "acct_a" },
      mockApi({ wallet: () => new Response("nope", { status: 500 }) }).fetchApi,
    );
    expect(report).toMatchObject({ status: "available", planLabel: "Pro" });
    if (report.status === "available") {
      expect(report.windows).toHaveLength(2);
      expect(report.balances).toBeUndefined();
    }
  });

  it("skips zero-limit windows and explains a non-personal workspace", async () => {
    const settings = ready([{ id: "acct_a", label: "A", cookie: "session=x" }]);
    const skipped = await fetchAccountUsage(
      settings,
      { accountId: "acct_a" },
      mockApi({
        plan: () =>
          json(
            planPayload({
              windows: [
                { durationSeconds: 18000, usedCredits: "0", limitCredits: "0" },
                {
                  durationSeconds: 604800,
                  usedCredits: "50",
                  limitCredits: "200",
                  resetsAt: "2026-11-19T00:00:00Z",
                },
              ],
            }),
          ),
      }).fetchApi,
    );
    expect(skipped.status).toBe("available");
    if (skipped.status === "available") {
      expect(skipped.windows.map((window) => window.id)).toEqual(["weekly"]);
    }

    const calls: string[] = [];
    const team = await fetchAccountUsage(
      settings,
      { accountId: "acct_a" },
      (async (input: RequestInfo | URL) => {
        calls.push(String(input));
        return json({ workspaceId: "ws_team", workspaceType: "team" });
      }) as typeof fetch,
    );
    expect(calls).toEqual([`${BASE}/v1/workspaces/current`]);
    expect(team).toMatchObject({
      status: "unavailable",
      problem: { kind: "no_quota" },
    });
  });

  it("rejects invalid responses and missing accounts", async () => {
    const settings = ready([{ id: "acct_a", label: "A", cookie: "session=x" }]);
    await expect(
      fetchAccountUsage(
        settings,
        { accountId: "acct_a" },
        mockApi({ current: () => json({ nope: true }) }).fetchApi,
      ),
    ).rejects.toThrow(/workspace response is invalid/);
    await expect(
      fetchAccountUsage(
        settings,
        { accountId: "acct_a" },
        mockApi({ plan: () => json({ windows: "bad" }) }).fetchApi,
      ),
    ).rejects.toThrow(/coding plan usage response is invalid/);
    await expect(
      fetchAccountUsage(settings, { accountId: "gone" }),
    ).rejects.toThrow(/no longer exists/);

    const invalid = {
      read: async () => ({ status: "invalid" as const, revision: "rev-1", error: "bad" }),
      subscribe: () => () => {},
    } as unknown as SettingsHandle;
    await expect(fetchAccountUsage(invalid, { accountId: "acct_a" })).rejects.toThrow(
      /invalid: bad/,
    );
  });

  it("rejects unsafe workspace ids, oversized windows and oversized responses", async () => {
    const settings = ready([{ id: "acct_a", label: "A", cookie: "session=x" }]);
    await expect(
      fetchAccountUsage(
        settings,
        { accountId: "acct_a" },
        mockApi({ current: () => json({ workspaceId: "../escape" }) }).fetchApi,
      ),
    ).rejects.toThrow(/workspace response is invalid/);

    const tooManyWindows = planPayload({
      windows: Array.from({ length: 33 }, () => ({
        durationSeconds: 18000,
        usedCredits: "1",
        limitCredits: "10",
      })),
    });
    await expect(
      fetchAccountUsage(
        settings,
        { accountId: "acct_a" },
        mockApi({ plan: () => json(tooManyWindows) }).fetchApi,
      ),
    ).rejects.toThrow(/coding plan usage response is invalid/);

    const oversized = new Response("{}", {
      status: 200,
      headers: { "content-type": "application/json", "content-length": String(4 * 1024 * 1024) },
    });
    await expect(
      fetchAccountUsage(
        settings,
        { accountId: "acct_a" },
        mockApi({ plan: () => oversized }).fetchApi,
      ),
    ).rejects.toThrow(/coding plan usage response is invalid/);

    const hugeWallet = await fetchAccountUsage(
      settings,
      { accountId: "acct_a" },
      mockApi({ wallet: () => json({ balanceUsd: "9".repeat(65) }) }).fetchApi,
    );
    expect(hugeWallet).toMatchObject({ status: "available", planLabel: "Pro" });
    if (hugeWallet.status === "available") {
      expect(hugeWallet.balances).toBeUndefined();
    }

    const outOfRangeWallet = await fetchAccountUsage(
      settings,
      { accountId: "acct_a" },
      mockApi({ wallet: () => json({ balanceUsd: 1e30 }) }).fetchApi,
    );
    if (outOfRangeWallet.status !== "available") throw new Error("expected available");
    expect(outOfRangeWallet.balances).toBeUndefined();

    const giantCredits = await fetchAccountUsage(
      settings,
      { accountId: "acct_a" },
      mockApi({
        plan: () =>
          json(
            planPayload({
              windows: [
                {
                  durationSeconds: 604800,
                  usedCredits: "9".repeat(30),
                  limitCredits: "9".repeat(30),
                },
              ],
            }),
          ),
      }).fetchApi,
    );
    if (giantCredits.status !== "available") throw new Error("expected available");
    expect(giantCredits.windows).toHaveLength(1);
    expect(Number.isFinite(giantCredits.windows[0]?.usedPct)).toBe(true);
    expect(giantCredits.windows[0]?.usedPct).toBeLessThanOrEqual(100);
  });

  it("normalizes Cookies and validates settings", () => {
    expect(normalizeCookie("  Cookie: a=1; b=2  ")).toBe("a=1; b=2");
    expect(normalizeCookie("a=1; b=2")).toBe("a=1; b=2");
    expect(cookieProblem("")).toBe("required");
    expect(cookieProblem("Cookie:   ")).toBe("required");
    expect(cookieProblem("a=1\nb=2")).toBe("multiline");
    expect(cookieProblem("x".repeat(8193))).toBe("too_long");

    const parsed = accountsSettings.schema.parse({
      accounts: [{ id: "acct_a", label: "  Personal  ", cookie: "Cookie: a=1" }],
    });
    expect(parsed.accounts[0]).toEqual({ id: "acct_a", label: "Personal", cookie: "a=1" });

    expect(() =>
      accountsSettings.schema.parse({ accounts: [{ id: "acct_a", label: "", cookie: "  " }] }),
    ).toThrow();
    expect(() =>
      accountsSettings.schema.parse({
        accounts: [{ id: "acct_a", label: "", cookie: "a=1\nb=2" }],
      }),
    ).toThrow();
    expect(() =>
      accountsSettings.schema.parse({
        accounts: [
          { id: "acct_a", label: "", cookie: "a=1" },
          { id: "acct_a", label: "", cookie: "a=2" },
        ],
      }),
    ).toThrow(/Duplicate account id/);
  });

  it("keeps duplicate console sessions valid for discovery and lists the first one", async () => {
    const parsed = accountsSettings.schema.parse({
      accounts: [
        { id: "acct_a", label: "first", cookie: "Cookie: session=same" },
        { id: "acct_b", label: "second", cookie: "session=same" },
      ],
    });
    expect(parsed.accounts).toHaveLength(2);
    const settings = {
      read: async () => ({ status: "ready" as const, revision: "rev-1", values: parsed }),
      subscribe: () => () => {},
    } as unknown as SettingsHandle;
    const accounts = await discoverAccounts(settings);
    expect(accounts.map((account) => account.label)).toEqual(["first"]);
    expect(accounts[0]?.input).toMatchObject({ accountId: "acct_a" });
  });
});
