import { describe, expect, it } from "vitest";
import {
  createUsageRecordsService,
  fetchUsageRecords,
  listUsageAccounts,
  type RecordsSettingsHandle,
} from "../server/records.js";
import { usageRecordsInputSchema } from "../shared/records.js";
import {
  formatClockTime,
  formatCompact,
  formatEntryDateTime,
  formatPercent,
  formatShortDate,
  formatUsd,
} from "../shared/format.js";

type Account = { id: string; label: string; cookie: string };

function ready(accounts: Account[]): RecordsSettingsHandle {
  const state = {
    status: "ready" as const,
    revision: "rev-1",
    values: { accounts },
  };
  return { read: async () => state, subscribe: () => () => {} } as unknown as RecordsSettingsHandle;
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const BASE = "https://amr-api.open-design.ai/api";
const WORKSPACE = { workspaceId: "ws_personal", workspaceName: "Personal", workspaceType: "personal" };

function summaryPayload(overrides: Record<string, unknown> = {}) {
  return {
    workspaceId: "ws_personal",
    source: "doris",
    summary: {
      totalRequests: 4,
      inputTokens: 1610,
      outputTokens: 175,
      cacheReadTokens: 200,
      cacheWriteTokens: 50,
      totalTokens: 1785,
      activeModelsCount: 3,
    },
    ...overrides,
  };
}

function usagePayload(overrides: Record<string, unknown> = {}) {
  return {
    workspaceId: "ws_personal",
    entries: [],
    hasMore: false,
    source: "doris",
    ...overrides,
  };
}

const NOW = new Date(2026, 11, 29, 12, 0, 0);
const local = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute, 0).toISOString();

function entry(overrides: Record<string, unknown> = {}) {
  return {
    id: "e1",
    type: "model_usage",
    amountUsd: "0.25",
    listChargedUsd: "0.5",
    usageType: "design_plan",
    model: "deepseek-v4.1-flash",
    inputTokens: 1000,
    outputTokens: 100,
    cacheReadTokens: 200,
    cacheWriteTokens: 50,
    createdAt: local(29, 10),
    apiKeyName: "key-a",
    ...overrides,
  };
}

type Call = { url: string; headers: Record<string, string>; redirect?: string };

function mockApi(routes: {
  current?: () => Response;
  summary?: (url: string) => Response;
  usage?: (url: string) => Response;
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
    if (url.startsWith(`${BASE}/v1/workspaces/ws_personal/billing/usage/summary`)) {
      return routes.summary ? routes.summary(url) : json(summaryPayload());
    }
    if (url.startsWith(`${BASE}/v1/workspaces/ws_personal/billing/usage?`)) {
      return routes.usage ? routes.usage(url) : json(usagePayload());
    }
    throw new Error(`unexpected URL ${url}`);
  }) as typeof fetch;
  return { fetchApi, calls };
}

describe("OpenDesign usage records", () => {
  it("aggregates records by model and day with console cost rules", async () => {
    const settings = ready([{ id: "acct_a", label: "Personal", cookie: "session=secret" }]);
    const entries = [
      entry(),
      entry({
        id: "e2",
        usageType: "payg",
        amountUsd: "-0.20",
        listChargedUsd: "9.99",
        inputTokens: 400,
        outputTokens: 50,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        createdAt: local(28, 9),
      }),
      entry({
        id: "e3",
        usageType: "design_plan",
        model: "minimax-m3.1-flash",
        amountUsd: "0.30",
        listChargedUsd: null,
        inputTokens: 200,
        outputTokens: 20,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        createdAt: local(28, 23, 30),
      }),
      entry({
        id: "e4",
        usageType: null,
        model: null,
        amountUsd: "0",
        listChargedUsd: null,
        inputTokens: 10,
        outputTokens: 5,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        createdAt: local(20, 8),
      }),
    ];
    const { fetchApi, calls } = mockApi({ usage: () => json(usagePayload({ entries, totalCount: 4 })) });

    const result = await fetchUsageRecords(settings, { accountId: "acct_a", range: "7" }, fetchApi, NOW);

    if (result.status !== "ok") throw new Error(`expected ok, got ${result.code}`);
    expect(result.requestedRange).toBe("7");
    expect(result.effectiveRange).toBe("7");
    expect(result.source).toBe("doris");
    expect(result.entriesCovered).toBe(3);
    expect(result.entriesComplete).toBe(true);
    expect(result.costUsd).toBe(1);
    expect(result.summary).toEqual(summaryPayload().summary);

    expect(result.models.map((model) => [model.model, model.requests, model.totalTokens, model.costUsd])).toEqual([
      ["deepseek-v4.1-flash", 2, 1550, 0.7],
      ["minimax-m3.1-flash", 1, 220, 0.3],
    ]);
    expect(result.models[0]).toMatchObject({
      inputTokens: 1400,
      outputTokens: 150,
      cacheReadTokens: 200,
      cacheWriteTokens: 50,
    });

    expect(result.days).toHaveLength(7);
    expect(result.days[0]?.date).toBe("2026-12-23");
    expect(result.days[result.days.length - 1]?.date).toBe("2026-12-29");
    const dec29 = result.days.find((day) => day.date === "2026-12-29");
    expect(dec29).toMatchObject({ requests: 1, totalTokens: 1100, costUsd: 0.5 });
    expect(dec29?.models.map((model) => [model.model, model.totalTokens])).toEqual([
      ["deepseek-v4.1-flash", 1100],
    ]);
    const dec28 = result.days.find((day) => day.date === "2026-12-28");
    expect(dec28).toMatchObject({ requests: 2, totalTokens: 670, costUsd: 0.5 });
    expect(dec28?.models.map((model) => [model.model, model.totalTokens])).toEqual([
      ["deepseek-v4.1-flash", 450],
      ["minimax-m3.1-flash", 220],
    ]);

    // The Dec 20 record falls outside the 7-day axis and is excluded everywhere, so the
    // daily totals and model totals describe the same set of records.
    expect(result.entries.map((row) => row.id)).toEqual(["e1", "e3", "e2"]);
    expect(result.entries[2]).toMatchObject({ model: "deepseek-v4.1-flash", usageType: "payg", costUsd: 0.2 });
    expect(result.entries[0]?.createdAt).toBe(local(29, 10));
    const dayTokens = result.days.reduce((sum, day) => sum + day.totalTokens, 0);
    const modelTokens = result.models.reduce((sum, model) => sum + model.totalTokens, 0);
    const dayCost = result.days.reduce((sum, day) => sum + day.costUsd, 0);
    expect(dayTokens).toBe(modelTokens);
    expect(dayCost).toBeCloseTo(result.costUsd, 6);

    expect(calls.every((call) => call.redirect === "error")).toBe(true);
    expect(calls[0]?.headers).toMatchObject({ Cookie: "session=secret" });
    expect(calls[0]?.headers["x-vela-workspace-id"]).toBeUndefined();
    expect(calls[1]?.headers["x-vela-workspace-id"]).toBe("ws_personal");
    expect(calls[1]?.url).toBe(`${BASE}/v1/workspaces/ws_personal/billing/usage/summary`);
    expect(calls[2]?.url).toBe(
      `${BASE}/v1/workspaces/ws_personal/billing/usage?limit=50`,
    );
  });

  it("requests the 30 day range with a from bound", async () => {
    const settings = ready([{ id: "acct_a", label: "Personal", cookie: "session=x" }]);
    const { fetchApi, calls } = mockApi({});
    const result = await fetchUsageRecords(settings, { accountId: "acct_a", range: "30" }, fetchApi, NOW);
    if (result.status !== "ok") throw new Error(`expected ok, got ${result.code}`);

    const start = new Date(NOW);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 29);
    const expectedFrom = start.toISOString();

    const summaryUrl = new URL(calls[1]!.url);
    expect(summaryUrl.searchParams.get("from")).toBe(expectedFrom);
    const usageUrl = new URL(calls[2]!.url);
    expect(usageUrl.searchParams.get("from")).toBe(expectedFrom);
    expect(usageUrl.searchParams.get("limit")).toBe("50");
    expect(result.requestedRange).toBe("30");
    expect(result.effectiveRange).toBe("30");
    expect(result.days).toHaveLength(30);
  });

  it("pages through records with the cursor", async () => {
    const settings = ready([{ id: "acct_a", label: "Personal", cookie: "session=x" }]);
    const usageUrls: string[] = [];
    const { fetchApi } = mockApi({
      usage: (url) => {
        usageUrls.push(url);
        if (usageUrls.length === 1) {
          return json(usagePayload({ entries: [entry()], hasMore: true, nextCursor: "cur2", totalCount: 2 }));
        }
        return json(
          usagePayload({
            entries: [entry({ id: "e2", createdAt: local(28, 9) })],
            hasMore: false,
            totalCount: 2,
          }),
        );
      },
    });

    const result = await fetchUsageRecords(settings, { accountId: "acct_a", range: "7" }, fetchApi, NOW);
    if (result.status !== "ok") throw new Error(`expected ok, got ${result.code}`);
    expect(usageUrls).toHaveLength(2);
    expect(new URL(usageUrls[1]!).searchParams.get("cursor")).toBe("cur2");
    expect(result.entriesCovered).toBe(2);
    expect(result.entriesComplete).toBe(true);
    expect(result.entries.map((row) => row.id)).toEqual(["e1", "e2"]);
  });

  it("stops paging at the 1,000-row budget", async () => {
    const settings = ready([{ id: "acct_a", label: "Personal", cookie: "session=x" }]);
    let pages = 0;
    const { fetchApi } = mockApi({
      usage: () => {
        pages += 1;
        const entries = Array.from({ length: 50 }, (_, index) =>
          entry({ id: `p${pages}-${index}`, createdAt: local(29, 10, index % 60) }),
        );
        return json(
          usagePayload({ entries, hasMore: true, nextCursor: `cur${pages}`, totalCount: 5000 }),
        );
      },
    });
    const result = await fetchUsageRecords(settings, { accountId: "acct_a", range: "7" }, fetchApi, NOW);
    if (result.status !== "ok") throw new Error(`expected ok, got ${result.code}`);
    expect(pages).toBe(20);
    expect(result.entriesCovered).toBe(1000);
    expect(result.entriesComplete).toBe(false);
    expect(result.entries).toHaveLength(200);
  });

  it("stops paging when the refresh deadline expires", async () => {
    const settings = ready([{ id: "acct_a", label: "Personal", cookie: "session=x" }]);
    let clock = 1_000_000;
    const usageUrls: string[] = [];
    const { fetchApi, calls } = mockApi({
      usage: (url) => {
        usageUrls.push(url);
        clock += 30_000;
        return json(
          usagePayload({
            entries: [entry()],
            hasMore: true,
            nextCursor: "next",
            totalCount: 2,
          }),
        );
      },
    });
    const result = await fetchUsageRecords(
      settings,
      { accountId: "acct_a", range: "7" },
      fetchApi,
      NOW,
      () => clock,
    );
    if (result.status !== "ok") throw new Error(`expected ok, got ${result.code}`);
    expect(usageUrls).toHaveLength(1);
    expect(calls).toHaveLength(3);
    expect(result.entriesCovered).toBe(1);
    expect(result.entriesComplete).toBe(false);
  });

  it("rejects oversized pages, invalid workspace ids and oversized bodies", async () => {
    const settings = ready([{ id: "acct_a", label: "Personal", cookie: "session=x" }]);

    const tooManyEntries = await fetchUsageRecords(
      settings,
      { accountId: "acct_a", range: "7" },
      mockApi({
        usage: () =>
          json(
            usagePayload({
              entries: Array.from({ length: 51 }, (_, index) => entry({ id: `e${index}` })),
            }),
          ),
      }).fetchApi,
      NOW,
    );
    expect(tooManyEntries).toEqual({ status: "error", code: "invalid" });

    const badWorkspace = await fetchUsageRecords(
      settings,
      { accountId: "acct_a", range: "7" },
      mockApi({
        current: () => json({ ...WORKSPACE, workspaceId: "../escape" }),
      }).fetchApi,
      NOW,
    );
    expect(badWorkspace).toEqual({ status: "error", code: "invalid" });

    const hugeBody = await fetchUsageRecords(
      settings,
      { accountId: "acct_a", range: "7" },
      mockApi({
        usage: () =>
          new Response("{}", {
            status: 200,
            headers: {
              "content-type": "application/json",
              "content-length": String(4 * 1024 * 1024),
            },
          }),
      }).fetchApi,
      NOW,
    );
    expect(hugeBody).toEqual({ status: "error", code: "invalid" });
  });

  it("lists deduplicated accounts without returning cookies", async () => {
    const settings = ready([
      { id: "acct_a", label: "Personal", cookie: "Cookie: session=secret-a" },
      { id: "acct_b", label: "Work", cookie: "session=secret-b" },
      { id: "acct_c", label: "Duplicate", cookie: "session=secret-a" },
    ]);
    const output = await listUsageAccounts(settings);
    expect(output).toEqual({
      status: "ok",
      accounts: [
        {
          id: "acct_a",
          label: "Personal",
          fingerprint: expect.stringMatching(/^[a-f0-9]{12}$/),
        },
        {
          id: "acct_b",
          label: "Work",
          fingerprint: expect.stringMatching(/^[a-f0-9]{12}$/),
        },
      ],
    });
    if (output.status !== "ok") throw new Error("expected ok");
    expect(output.accounts[0]?.fingerprint).not.toBe(output.accounts[1]?.fingerprint);
    expect(JSON.stringify(output)).not.toContain("secret-a");
    expect(JSON.stringify(output)).not.toContain("secret-b");
  });

  it("marks statistics incomplete when the server stops returning a cursor", async () => {
    const settings = ready([{ id: "acct_a", label: "Personal", cookie: "session=x" }]);
    const { fetchApi } = mockApi({
      usage: () => json(usagePayload({ entries: [entry()], hasMore: true })),
    });
    const result = await fetchUsageRecords(settings, { accountId: "acct_a", range: "7" }, fetchApi, NOW);
    if (result.status !== "ok") throw new Error(`expected ok, got ${result.code}`);
    expect(result.entriesCovered).toBe(1);
    expect(result.entriesComplete).toBe(false);
  });

  it("falls back to 7 days for postgres-backed workspaces", async () => {
    const settings = ready([{ id: "acct_a", label: "Personal", cookie: "session=x" }]);
    const summaryUrls: string[] = [];
    const usageUrls: string[] = [];
    const { fetchApi } = mockApi({
      summary: (url) => {
        summaryUrls.push(url);
        return json(summaryPayload({ source: "postgres" }));
      },
      usage: (url) => {
        usageUrls.push(url);
        return json(usagePayload({ source: "postgres" }));
      },
    });

    const result = await fetchUsageRecords(settings, { accountId: "acct_a", range: "30" }, fetchApi, NOW);
    if (result.status !== "ok") throw new Error(`expected ok, got ${result.code}`);
    expect(summaryUrls).toHaveLength(2);
    expect(new URL(summaryUrls[0]!).searchParams.get("from")).not.toBeNull();
    expect(new URL(summaryUrls[1]!).searchParams.get("from")).toBeNull();
    expect(new URL(usageUrls[0]!).searchParams.get("from")).toBeNull();
    expect(result.requestedRange).toBe("30");
    expect(result.effectiveRange).toBe("7");
    expect(result.source).toBe("postgres");
    expect(result.days).toHaveLength(7);
  });

  it("maps auth, permission, invalid and network failures", async () => {
    const settings = ready([{ id: "acct_a", label: "A", cookie: "session=x" }]);

    const unauthorized = await fetchUsageRecords(
      settings,
      { accountId: "acct_a" },
      mockApi({ current: () => json({ error: "nope" }, 401) }).fetchApi,
      NOW,
    );
    expect(unauthorized).toEqual({ status: "error", code: "unauthorized", httpStatus: 401 });

    const workspaceCalls = mockApi({
      current: () =>
        json({
          ...WORKSPACE,
          permissions: { canViewUsage: false },
        }),
    });
    const forbidden = await fetchUsageRecords(
      settings,
      { accountId: "acct_a" },
      workspaceCalls.fetchApi,
      NOW,
    );
    expect(forbidden).toEqual({ status: "error", code: "forbidden", httpStatus: 403 });
    expect(workspaceCalls.calls).toHaveLength(1);

    const summaryDenied = await fetchUsageRecords(
      settings,
      { accountId: "acct_a" },
      mockApi({ summary: () => json({}, 403) }).fetchApi,
      NOW,
    );
    expect(summaryDenied).toEqual({ status: "error", code: "forbidden", httpStatus: 403 });

    const invalidSummary = await fetchUsageRecords(
      settings,
      { accountId: "acct_a" },
      mockApi({ summary: () => json({ summary: { totalRequests: "many" } }) }).fetchApi,
      NOW,
    );
    expect(invalidSummary).toEqual({ status: "error", code: "invalid" });

    const invalidUsage = await fetchUsageRecords(
      settings,
      { accountId: "acct_a" },
      mockApi({ usage: () => json({ entries: "nope" }) }).fetchApi,
      NOW,
    );
    expect(invalidUsage).toEqual({ status: "error", code: "invalid" });

    const usageFailed = await fetchUsageRecords(
      settings,
      { accountId: "acct_a" },
      mockApi({ usage: () => json({}, 500) }).fetchApi,
      NOW,
    );
    expect(usageFailed).toEqual({ status: "error", code: "http", httpStatus: 500 });

    const network = await fetchUsageRecords(
      settings,
      { accountId: "acct_a" },
      (async () => {
        throw new TypeError("offline");
      }) as unknown as typeof fetch,
      NOW,
    );
    expect(network).toEqual({ status: "error", code: "network" });

    expect(
      await fetchUsageRecords(settings, { accountId: "gone" }, mockApi({}).fetchApi, NOW),
    ).toEqual({ status: "error", code: "account_missing" });
    expect(
      await fetchUsageRecords(ready([]), { accountId: "acct_a" }, mockApi({}).fetchApi, NOW),
    ).toEqual({ status: "error", code: "no_accounts" });
    expect(
      await fetchUsageRecords(
        settings,
        { accountId: "acct_a", range: "9" },
        mockApi({}).fetchApi,
        NOW,
      ),
    ).toEqual({ status: "error", code: "invalid" });

    const invalidSettings = {
      read: async () => ({ status: "invalid" as const, revision: "rev-1", error: "bad" }),
      subscribe: () => () => {},
    } as unknown as RecordsSettingsHandle;
    expect(
      await fetchUsageRecords(invalidSettings, { accountId: "acct_a" }, mockApi({}).fetchApi, NOW),
    ).toEqual({ status: "error", code: "settings_invalid" });
  });

  it("defaults the input range to 7 days", () => {
    expect(usageRecordsInputSchema.parse({ accountId: "acct_a" })).toEqual({
      accountId: "acct_a",
      range: "7",
      refresh: false,
    });
  });

  it("serves cached results first, refreshes on demand and keeps cache on failure", async () => {
    const settings = ready([{ id: "acct_a", label: "Personal", cookie: "session=secret" }]);
    let fail = false;
    const { fetchApi, calls } = mockApi({
      current: () => (fail ? json({ error: "boom" }, 500) : json(WORKSPACE)),
    });
    const service = createUsageRecordsService(settings, {
      fetchApi,
      now: () => NOW,
      clock: () => 1000,
    });

    const first = await service.handle({ accountId: "acct_a", range: "7" });
    if (first.status !== "ok") throw new Error(`expected ok, got ${first.code}`);
    expect(first.fromCache).toBe(false);
    expect(calls).toHaveLength(3);

    const cached = await service.handle({ accountId: "acct_a", range: "7" });
    if (cached.status !== "ok") throw new Error(`expected ok, got ${cached.code}`);
    expect(cached.fromCache).toBe(true);
    expect(cached.generatedAt).toBe(first.generatedAt);
    expect(calls).toHaveLength(3);

    const refreshed = await service.handle({
      accountId: "acct_a",
      range: "7",
      refresh: true,
    });
    if (refreshed.status !== "ok") throw new Error(`expected ok, got ${refreshed.code}`);
    expect(refreshed.fromCache).toBe(false);
    expect(calls).toHaveLength(6);

    fail = true;
    const failed = await service.handle({ accountId: "acct_a", range: "7", refresh: true });
    expect(failed).toEqual({ status: "error", code: "http", httpStatus: 500 });
    const stillCached = await service.handle({ accountId: "acct_a", range: "7" });
    if (stillCached.status !== "ok") throw new Error("expected cached ok");
    expect(stillCached.fromCache).toBe(true);
  });

  it("coalesces concurrent identical refreshes and invalidates on cookie change", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let fetchCount = 0;
    const fetchApi = (async (input: RequestInfo | URL) => {
      fetchCount += 1;
      await gate;
      const url = String(input);
      if (url.endsWith("/workspaces/current")) return json(WORKSPACE);
      if (url.includes("/usage/summary")) return json(summaryPayload());
      return json(usagePayload());
    }) as typeof fetch;
    const settings = ready([{ id: "acct_a", label: "A", cookie: "session=x" }]);
    const service = createUsageRecordsService(settings, {
      fetchApi,
      now: () => NOW,
      clock: () => 1000,
    });
    const p1 = service.handle({ accountId: "acct_a", range: "7", refresh: true });
    const p2 = service.handle({ accountId: "acct_a", range: "7", refresh: true });
    release();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(fetchCount).toBe(3);
    expect(r1).toEqual(r2);

    let cookie = "session=old";
    const mutableSettings = {
      read: async () => ({
        status: "ready" as const,
        revision: "rev-1",
        values: { accounts: [{ id: "acct_a", label: "A", cookie }] },
      }),
      subscribe: () => () => {},
    } as unknown as RecordsSettingsHandle;
    const { fetchApi: api2, calls } = mockApi({});
    const service2 = createUsageRecordsService(mutableSettings, {
      fetchApi: api2,
      now: () => NOW,
      clock: () => 1000,
    });
    await service2.handle({ accountId: "acct_a", range: "7" });
    expect(calls).toHaveLength(3);
    cookie = "session=new";
    const afterChange = await service2.handle({ accountId: "acct_a", range: "7" });
    if (afterChange.status !== "ok") throw new Error("expected ok");
    expect(afterChange.fromCache).toBe(false);
    expect(calls).toHaveLength(6);
    expect(calls[3]?.headers.Cookie).toBe("session=new");
  });

  it("does not let an older cookie refresh overwrite a newer cookie result", async () => {
    let cookie = "session=old";
    const settings = {
      read: async () => ({
        status: "ready" as const,
        revision: "rev-1",
        values: { accounts: [{ id: "acct_a", label: "A", cookie }] },
      }),
      subscribe: () => () => {},
    } as unknown as RecordsSettingsHandle;
    let releaseOld!: () => void;
    const oldGate = new Promise<void>((resolve) => {
      releaseOld = resolve;
    });
    let calls = 0;
    const fetchApi = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls += 1;
      const url = String(input);
      const sentCookie = (init?.headers as Record<string, string> | undefined)?.Cookie;
      if (url === `${BASE}/v1/workspaces/current`) {
        if (sentCookie === "session=old") await oldGate;
        return json(WORKSPACE);
      }
      if (url.includes("/billing/usage/summary")) {
        const base = summaryPayload();
        return json(
          summaryPayload({
            summary: {
              ...base.summary,
              totalRequests: sentCookie === "session=old" ? 1 : 2,
            },
          }),
        );
      }
      return json(usagePayload({ entries: [], totalCount: 0 }));
    }) as typeof fetch;
    const service = createUsageRecordsService(settings, {
      fetchApi,
      now: () => NOW,
      clock: () => 1000,
    });

    const oldFlight = service.handle({ accountId: "acct_a", range: "7", refresh: true });
    cookie = "session=new";
    const fresh = await service.handle({ accountId: "acct_a", range: "7", refresh: true });
    if (fresh.status !== "ok") throw new Error("expected fresh ok");
    expect(fresh.summary.totalRequests).toBe(2);

    const whileOldPending = await service.handle({ accountId: "acct_a", range: "7" });
    if (whileOldPending.status !== "ok") throw new Error("expected cached ok");
    expect(whileOldPending.fromCache).toBe(true);
    expect(whileOldPending.summary.totalRequests).toBe(2);

    releaseOld();
    await oldFlight;
    const afterOld = await service.handle({ accountId: "acct_a", range: "7" });
    if (afterOld.status !== "ok") throw new Error("expected cached ok");
    expect(afterOld.fromCache).toBe(true);
    expect(afterOld.summary.totalRequests).toBe(2);
    const callsBefore = calls;
    const again = await service.handle({ accountId: "acct_a", range: "7" });
    if (again.status !== "ok") throw new Error("expected cached ok");
    expect(again.fromCache).toBe(true);
    expect(calls).toBe(callsBefore);
  });

  it("promotes cache hits before evicting the least recently used entry", async () => {
    const accounts = Array.from({ length: 9 }, (_, index) => ({
      id: `acct_${index}`,
      label: `Account ${index}`,
      cookie: `session=${index}`,
    }));
    const { fetchApi, calls } = mockApi({});
    const service = createUsageRecordsService(ready(accounts), {
      fetchApi,
      now: () => NOW,
      clock: () => 1000,
    });
    for (let index = 0; index < 8; index++) {
      await service.handle({ accountId: `acct_${index}`, range: "7" });
    }
    expect(calls).toHaveLength(24);
    const hit = await service.handle({ accountId: "acct_0", range: "7" });
    if (hit.status !== "ok") throw new Error("expected cached ok");
    expect(hit.fromCache).toBe(true);
    expect(calls).toHaveLength(24);
    await service.handle({ accountId: "acct_8", range: "7" });
    expect(calls).toHaveLength(27);
    const kept = await service.handle({ accountId: "acct_0", range: "7" });
    if (kept.status !== "ok") throw new Error("expected cached ok");
    expect(kept.fromCache).toBe(true);
    expect(calls).toHaveLength(27);
    const evicted = await service.handle({ accountId: "acct_1", range: "7" });
    if (evicted.status !== "ok") throw new Error("expected fresh ok");
    expect(evicted.fromCache).toBe(false);
    expect(calls).toHaveLength(30);
  });

  it("bounds the cache to eight account/range entries", async () => {
    const accounts = Array.from({ length: 10 }, (_, index) => ({
      id: `acct_${index}`,
      label: `Account ${index}`,
      cookie: `session=${index}`,
    }));
    const { fetchApi, calls } = mockApi({});
    const service = createUsageRecordsService(ready(accounts), {
      fetchApi,
      now: () => NOW,
      clock: () => 1000,
    });
    for (const account of accounts) {
      const result = await service.handle({ accountId: account.id, range: "7" });
      expect(result.status).toBe("ok");
    }
    expect(calls).toHaveLength(30);
    const oldest = await service.handle({ accountId: "acct_0", range: "7" });
    if (oldest.status !== "ok") throw new Error("expected ok");
    expect(oldest.fromCache).toBe(false);
    expect(calls).toHaveLength(33);
    const newest = await service.handle({ accountId: "acct_9", range: "7" });
    if (newest.status !== "ok") throw new Error("expected ok");
    expect(newest.fromCache).toBe(true);
    expect(calls).toHaveLength(33);
  });

  it("formats compact numbers, USD, percentages and short dates", () => {
    expect(formatCompact(0)).toBe("0");
    expect(formatCompact(934)).toBe("934");
    expect(formatCompact(65_200)).toBe("65.2K");
    expect(formatCompact(71_740_000)).toBe("71.74M");
    expect(formatCompact(999_999)).toBe("1M");
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(1.49)).toBe("$1.49");
    expect(formatUsd(0.001)).toBe("$0.0010");
    expect(formatUsd(0.00001)).toBe("<$0.0001");
    expect(formatPercent(1, 3)).toBe("33%");
    expect(formatPercent(1, 200)).toBe("0.5%");
    expect(formatPercent(1, 0)).toBe("0%");
    expect(formatShortDate("2026-12-16")).toBe("12-16");
    expect(formatEntryDateTime("2026-12-29T16:30:00.000Z", "UTC")).toBe("12-29 16:30");
    expect(formatEntryDateTime("2026-12-29T16:30:00.000Z", "Asia/Shanghai")).toBe("12-30 00:30");
    expect(formatEntryDateTime("bad", "UTC")).toBe("—");
    expect(formatClockTime(new Date("2026-12-29T16:30:05.000Z"), "UTC")).toBe("16:30:05");
    expect(formatClockTime(new Date("2026-12-29T16:30:05.000Z"), "Asia/Shanghai")).toBe("00:30:05");
  });
});
