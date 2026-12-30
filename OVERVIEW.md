OpenDesign Multi Usage brings OpenDesign usage to Paseo. It shows OpenDesign plan limits and wallet balances in Paseo's Usage view, sidebar summary and composer context popover, with a separate card for each OpenDesign Cloud console session. It also adds an OpenDesign Usage page with usage records, token statistics, model breakdown and daily trends, plus a settings page for managing sessions.

![OpenDesign Usage page](https://raw.githubusercontent.com/leonaii/opendesign-multi-usage/main/assets/screenshot-records-overview-light.png)

![OpenDesign account card in Paseo Usage](https://raw.githubusercontent.com/leonaii/opendesign-multi-usage/main/assets/screenshot-usage-light.png)

## Setup

Requires Paseo 0.22.4 or newer on both the daemon and the app. The daemon host can run Windows, macOS or Linux. There is no separate build or runtime installation step.

Sign in to OpenDesign Cloud at open-design.ai/cloud in a browser, open the browser's developer tools on the Network tab, refresh the page, select any request to amr-api.open-design.ai, and copy its Cookie request header. Then open Settings → Plugins → OpenDesign Multi Usage, add an account, paste the Cookie header and save. Repeat for each console session you want to track. Open Usage or the sidebar usage summary and select Refresh, or run `paseo usage ls --refresh`, to fetch current data.

The usage endpoints accept only the console web session and reject OpenDesign API Keys such as sk-amr keys. The session expires with the browser login. When the card reports that the session was rejected, copy a fresh Cookie header from the browser and update the account in the plugin settings.

## What it shows

- Usage cards: every active Design Plan window returned by the console, with used percentage, credits and reset time, plus the workspace wallet balance when available. Each configured console session is a separate account card under OpenDesign.
- OpenDesign Usage page: overview cards for requests, tokens, estimated cost and active models; a stacked daily chart by model; a daily token trend; a model details table; and recent usage records. Switch between configured accounts and 7 or 30 days.
- Account settings: add, edit or remove console sessions, with the Cookie masked after saving. Duplicate console sessions are rejected.

The usage page loads at most 1,000 detail records per refresh (up to 20 pages of 50) for charts and tables, and shows the latest 200 records in the list. When more records exist or the refresh reaches its time limit, the page shows a partial-data notice. Overview request and token counts come from the console summary endpoint. Records outside the selected day range are excluded from model, cost and daily totals. Days and times use the daemon host's time zone. Workspaces backed by the console's postgres data source keep only 7 days, so a 30-day request falls back to 7 days with a notice.

## Cached loading and refresh

When you reopen the page or switch account or range, the last loaded data appears immediately and updates in the background. The Refresh button requests another update without clearing the current view. If a refresh fails, the last data stays visible with a notice and a Retry button.

The page keeps a bounded in-memory cache only and does not write cached usage to disk. Failed refreshes never replace cached data. Paseo's sidebar summary polls usage about every five minutes while it is visible; the Usage cards cache successful results for one minute. Refresh in Usage and `paseo usage ls --refresh` force a new request.

## Data and permissions

Each console Cookie header is stored in the daemon host's plugin settings file under `$PASEO_HOME/plugin-settings/opendesign-multi-usage/` and is masked in the settings UI. Paseo shares host-scoped settings with authorized clients so the settings page can render and edit them. Restrict access to the host and its `$PASEO_HOME` directory. The Cookie is not written to reports or logs; report inputs carry only the account ID and a 12-character SHA-256 fingerprint.

The plugin requests only `https://amr-api.open-design.ai`: the current workspace, Design Plan usage, wallet balance, usage summary and usage records. Requests send the Cookie header, `Origin: https://open-design.ai` and the workspace ID in `x-vela-workspace-id`. Redirects are not followed. The usage page makes these requests on the daemon host through plugin RPC; RPC results contain workspace usage data and never the Cookie. The account list RPC returns account IDs, labels and session fingerprints, not cookies.

The plugin reads no other local files, starts no subprocesses, has no runtime npm dependencies and needs no build step. Upstream responses and arrays are size-limited, and refreshes have time limits.

## Limitations

- Only the active workspace of each console session is read. Switching workspaces in OpenDesign Cloud changes what the next refresh reads.
- Design Plan usage is available only in a personal workspace. If the active workspace is not personal, the account reports that Design Plan usage is only available in a personal workspace.
- Plans without an active Design Plan show only the wallet balance, or a no-quota message when no balance is returned.
- The usage page needs the workspace membership permission to view usage. Without it, the page reports that the workspace cannot view usage details.
- Cost follows the console display convention: Design Plan records use the list price and pay-as-you-go records use the charged amount. When a range has more than 1,000 records, cost and charts cover only the loaded records and the page shows a partial-data notice.
- The chart renders at most 7 models plus an aggregated Other models row, the model details table shows at most the top 100 models by cost, and the usage records list shows the latest 200 loaded records, revealing 40 more at a time as you scroll.
- The console Cookie is stored in plain text in the daemon host's plugin settings file. Protect `$PASEO_HOME` with OS account permissions.
- The settings page, account cards and usage page use built-in Paseo components and are translated for English and Simplified Chinese only.
