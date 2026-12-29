OpenDesign Multi Usage shows the OpenDesign Design Plan usage and wallet balance of one or more OpenDesign Cloud console sessions as separate accounts in Paseo's Usage view and sidebar summary. Each account appears with its own cards under OpenDesign. The plugin adds an Accounts settings page, a top-of-sidebar **OpenDesign Usage** menu entry and a full usage page.

## Usage page

The **OpenDesign Usage** sidebar entry (also available from the Command Center) opens a screen for the selected account and a 7-day or 30-day range. It shows:

- Overview cards: requests, total/input/output/cache-read/cache-write tokens, estimated cost and active models.
- Usage by model: a stacked daily chart per model with a Total / Input / Output / Cache metric switch, plus per-model totals and share.
- Daily trend of total tokens: clickable daily bars with the selected day's summary.
- Model details: a table of requests, tokens and cost per model, sorted by cost.
- Usage details: the latest usage records with time, model, tokens, usage type and cost; the list shows up to 200 latest records and can reveal them 50 at a time.

The page loads from the console's own Usage Records endpoints through the plugin's RPC on the daemon host. At most 1,000 records are fetched (up to 20 pages of 50) per refresh for the model and daily statistics; the overview's request/token counts come from the summary endpoint. When more records exist or the refresh reaches its time budget, the page shows a partial-data notice. Records outside the selected day range are excluded from model, cost and daily totals, and day buckets and displayed times use the daemon host's time zone. A 25-second wall-clock deadline covers the whole refresh. Workspaces whose console data source is `postgres` only keep 7 days, so a 30-day request falls back to 7 days with a notice. The page needs the workspace membership permission to view usage; without it the page reports the missing permission.

## Caching and refresh

The page keeps a bounded in-memory cache only. The client process keeps up to 8 results keyed by account, session fingerprint and range; the daemon keeps up to 8 recent account/range results in an LRU cache that is invalidated when that account's Cookie changes. Nothing is written to disk, and failed refreshes never replace cached data.

When the page opens or the account/range changes, it shows cached data immediately (client cache, then daemon cache) with a small **Updating…** chip and refreshes in the background. **Refresh** starts another background refresh while keeping the current data visible; identical in-flight RPCs are coalesced. If a refresh fails, the last data stays with a notice and Retry action. Empty, missing-permission, unauthorized and no-account states render a friendly state card with the relevant actions.

## Setup

Requires Paseo 0.22.4 or newer on both the daemon and app. The daemon host can run Windows, macOS or Linux; there is no separate build or runtime installation step.

Sign in to OpenDesign Cloud at open-design.ai/cloud in a browser, open the browser's developer tools on the Network tab, refresh the page, select any request to amr-api.open-design.ai, and copy its Cookie request header. Then open Settings → Plugins → OpenDesign Multi Usage, add an account, paste that Cookie header and save. Repeat for each console session you want to track. Open Usage or the sidebar usage summary and select Refresh to fetch the current quota, or run `paseo usage ls --refresh`.

The usage endpoints accept only the console web session and refuse OpenDesign API Keys such as sk-amr keys. The session expires with the browser login; when the card reports the session as rejected, copy a fresh Cookie header from the browser and update the account in the plugin settings.

Design Plan usage is read for the active personal workspace of the session. If the session's active workspace is not personal, the account reports that Design Plan usage is only available in a personal workspace. The wallet balance is supplemental; if it cannot be read, the plan windows still appear.

## Data and network

- Each console Cookie header is stored in the daemon host's plugin settings file `$PASEO_HOME/plugin-settings/opendesign-multi-usage/accounts.json` and is masked in the settings UI. It is not written to reports or logs; report inputs carry only the account ID and a 12-character SHA-256 fingerprint. Paseo's settings API shares host-scoped settings with authorized clients so the settings page can render and edit them; restrict access to the host and its `$PASEO_HOME` directory.
- The plugin requests `https://amr-api.open-design.ai/api/v1/workspaces/current`, then `https://amr-api.open-design.ai/api/v1/workspaces/{workspaceId}/billing/coding-plan-usage` and `https://amr-api.open-design.ai/api/v1/workspaces/{workspaceId}/wallet/balance` with the Cookie header, `Origin: https://open-design.ai` and the workspace ID in `x-vela-workspace-id`. The usage page additionally requests `https://amr-api.open-design.ai/api/v1/workspaces/{workspaceId}/billing/usage/summary` and `https://amr-api.open-design.ai/api/v1/workspaces/{workspaceId}/billing/usage` with the same headers (plus `limit`, `cursor` and `from` query parameters). Redirects are not followed. Nothing else is sent over the network.
- The usage page calls these endpoints on the daemon host through the plugin's RPC; RPC results contain workspace usage data only, never the Cookie. The usage page's account list RPC returns account IDs, labels and 12-character session fingerprints, never cookies.
- Upstream JSON responses are capped at 2 MiB, arrays and strings have bounded sizes, per-request timeouts are 8–15 seconds depending on the endpoint, and the usage records refresh has a 25-second wall-clock deadline covering all requests. Concurrent identical usage records requests are coalesced.
- The plugin reads no other files and starts no subprocesses. It has no runtime npm dependencies and no build step.

## Refresh behavior

Paseo's client polls usage about every five minutes while the sidebar usage summary is visible. This source caches successful results for one minute, so reopening Usage after a minute or selecting Refresh gets current data sooner. Usage → Refresh and `paseo usage ls --refresh` always force a request.

## Limitations

- Only the active workspace of each console session is read; switching workspaces in OpenDesign Cloud changes what the next refresh reads.
- Plans without an active Design Plan show only the wallet balance, or a no-quota message when no balance is returned.
- The usage page shows data for the active workspace of the session. Cost is summed from the loaded detail records (following the console display convention: Design Plan at list price, pay-as-you-go at the charged amount); when a range holds more than 1,000 records the page shows a partial-data notice and the model/day charts only cover the loaded records.
- The chart renders at most 7 models plus an aggregated **Other models** row, the model details table shows at most the top 100 models by cost, and the usage records list shows the latest 200 loaded records, revealing 40 more at a time as you scroll.
- Records with timestamps outside the selected 7-day or 30-day day axis are excluded from model, cost, entry and daily totals so all sections describe the same set of records. Day buckets and displayed times use the daemon host's time zone.
- The console Cookie is stored in plain text in the daemon host's plugin settings file; protect `$PASEO_HOME` with OS account permissions.
- The settings page, account cards and usage page use built-in Paseo components and are translated for English and Simplified Chinese only.
