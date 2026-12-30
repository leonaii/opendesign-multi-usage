# OpenDesign Multi Usage

为 Paseo 带来 OpenDesign 用量能力：在 Paseo 的 Usage 视图、侧栏摘要和输入框上下文弹窗中显示 OpenDesign Cloud 的套餐用量、钱包余额与多账号状态，并提供侧栏用量明细页面。

Bring OpenDesign usage to Paseo: plan limits, wallet balance and usage records for one or more OpenDesign Cloud console sessions, shown in Paseo's Usage view, sidebar summary and composer context popover.

<p align="center">
  <img src="assets/screenshot-context-usage-zh.png" alt="OpenDesign usage in the Paseo composer context popover" width="300">
  <img src="assets/screenshot-usage-popover-zh.png" alt="OpenDesign account card in Paseo Usage" width="560">
</p>

*OpenDesign usage appears in the composer context popover and as its own account card in Paseo's Usage view.*

## Features / 功能

- **Design Plan windows**: every active plan window returned by the console, such as the weekly window, with used percentage, credits and reset time.
- **Wallet balance**: the workspace wallet balance in USD alongside the plan windows.
- **Multiple accounts**: add several console sessions (for example Personal and Work); each appears as its own card under **OpenDesign**.
- **Usage records and statistics page**: requests, input/output/cache tokens, estimated cost and active models; a stacked daily chart by model; a daily total-tokens trend; a model details table; and the latest usage records. Switch between 7 and 30 days and between configured accounts.
- **Cached loading**: reopening the page or switching account/range renders the last cached data immediately, marks it as updating and refreshes in the background; the Refresh button reloads again without clearing the current view. If a refresh fails, the last data stays with a clear notice and Retry.
- **Compact business layout**: dense metric tiles, segmented controls, status chips (Live / Updating / Partial / Stale), bordered notices, scroll-triggered infinite loading for usage records, and bounded chart/table rendering.
- **Bilingual UI**: English and Simplified Chinese, following Paseo's language setting.
- **Lightweight**: no build step, no runtime npm dependencies, no local subprocesses; upstream work is coalesced and bounded.

- **Design Plan 计划窗口**：显示控制台返回的全部生效窗口（例如每周窗口）的已用百分比、额度和重置时间。
- **钱包余额**：同时显示工作区钱包的美元余额。
- **多账号**：可添加多个控制台会话（例如个人和工作），每个会话在 **OpenDesign** 下显示为独立卡片。
- **用量明细与统计页面**：展示请求数、输入/输出/缓存 Tokens、估算费用、活跃模型、按模型堆叠的每日分布图、每日总 Tokens 趋势、按模型明细表和最新用量记录；支持 7 天 / 30 天切换与账号切换。
- **缓存加载**：重新打开页面或切换账号/范围时，先立即显示上次缓存的数据并标记“更新中”，随后后台刷新；点击刷新按钮可再次刷新且不会清空当前视图。刷新失败时保留上次数据，并给出明确提示和重试按钮。
- **紧凑商务界面**：紧凑指标卡、分段控件、状态标签（实时 / 更新中 / 部分数据 / 缓存数据）、带色边框提醒、用量明细滚动触发无限加载，图表和表格渲染量有上限。
- **中英双语界面**：内置英文和简体中文，跟随 Paseo 语言设置。
- **轻量**：无需构建，无运行时 npm 依赖，不启动本地子进程；上游请求会合并并限制资源占用。

## Screenshots / 界面截图

Screenshots are captured from the running Paseo desktop app.

![OpenDesign Usage records page](assets/screenshot-records-overview-light.png)

*OpenDesign Usage page: account and range controls, overview cards, model distribution and daily trend.*

![OpenDesign account card in Paseo Usage](assets/screenshot-usage-light.png)

*Paseo Usage view: the OpenDesign account card with Design Plan windows and wallet balance.*

![OpenDesign Multi Usage settings](assets/screenshot-settings-light.png)

*Settings → Plugins → OpenDesign Multi Usage: console session setup, masked accounts and data notes.*

![Model details and usage records](assets/screenshot-records-details-light.png)

*Usage page details: cost-sorted model table and compact usage records with type badges, API Key names and scroll-triggered loading.*

![Cached refresh](assets/screenshot-refresh-light.png)

*Cached data stays visible while the page refreshes in the background; the header chip and Refresh button show the subtle progress state.*

## Requirements / 环境要求

- Paseo 0.22.4 or newer (daemon and app)
- An OpenDesign Cloud account and a browser signed in to `https://open-design.ai/cloud`
- Windows, macOS or Linux daemon host

## Setup / 设置

1. Sign in to OpenDesign Cloud at `https://open-design.ai/cloud` in your browser.
2. Open DevTools (F12) → **Network**, refresh the page, select any request to `amr-api.open-design.ai`, and copy its whole `Cookie` request header (the `Cookie: ...` line or just its value).
3. In Paseo, open **Settings → Plugins → OpenDesign Multi Usage**.
4. Select **Add account**, give it a name (optional), paste the Cookie header, and save.
5. Open **Usage** or the sidebar usage summary. The account appears under **OpenDesign** with its Design Plan windows and wallet balance. Use **Refresh** or `paseo usage ls --refresh` to fetch immediately.
6. Select **OpenDesign Usage** at the top of the Paseo sidebar (or search "OpenDesign Usage" in the Command Center) for usage records and statistics. Pick an account and 7 or 30 days; use **Refresh** to reload.
7. When the browser session expires, copy a new Cookie header and update the account in the plugin settings.

中文步骤：

1. 在浏览器中登录 OpenDesign Cloud（`https://open-design.ai/cloud`）。
2. 按 F12 打开开发者工具 → **Network**，刷新页面，任选一条发往 `amr-api.open-design.ai` 的请求，复制完整的 `Cookie` 请求头（`Cookie: ...` 整行或等号右边的内容）。
3. 在 Paseo 中打开 **设置 → 插件 → OpenDesign Multi Usage**。
4. 点击 **添加账号**，填写名称（可选），粘贴 Cookie 请求头并保存。
5. 打开 **Usage** 或侧栏用量摘要，账号会显示在 **OpenDesign** 下，包含 Design Plan 窗口和钱包余额。可在 Usage 点击 **Refresh** 或运行 `paseo usage ls --refresh` 立即刷新。
6. 查看用量明细与统计：点击 Paseo 侧栏顶部的 **OpenDesign 用量** 菜单（或在命令中心搜索 "OpenDesign 用量"），选择账号和 7 天 / 30 天范围，点击刷新重新加载。
7. 浏览器会话过期后，重新复制新的 Cookie 请求头并在插件设置里更新。

## Important notes / 注意事项

- OpenDesign's usage endpoints accept only the console web session; an OpenDesign relay API Key (`sk-amr…`) is rejected with `401`. The plugin therefore asks for the console Cookie header instead of an API Key.
- Design Plan usage is read for the active personal workspace of the session. If the session's active workspace is not a personal workspace, the card reports that Design Plan usage is only available in a personal workspace.
- The session expires with the browser login. If Usage shows the session as rejected (HTTP 401/403), copy a fresh Cookie header from the browser and update the account.
- Duplicate console sessions cannot be added in settings; if duplicates already exist in the settings file, the first entry is used and the rest are ignored without hiding every account.
- Endpoint reference: `GET https://amr-api.open-design.ai/api/v1/workspaces/current`, `GET /api/v1/workspaces/{workspaceId}/billing/coding-plan-usage`, `GET /api/v1/workspaces/{workspaceId}/wallet/balance`, `GET /api/v1/workspaces/{workspaceId}/billing/usage` and `GET /api/v1/workspaces/{workspaceId}/billing/usage/summary`.
- The **OpenDesign Usage** page needs the workspace membership permission to view usage (`canViewUsage`); when it is missing, the page reports that this workspace cannot view usage details. A workspace backed by the console's `postgres` source keeps only 7 days; choosing 30 days then falls back to 7 days with a notice.
- Overview cards (requests, tokens, active models) come from the console summary endpoint. Cost, model details, charts and usage records are computed from the detail records loaded in that refresh (at most 1,000 records across up to 20 pages of 50; the record list shows the latest 200). When more records exist or the refresh reaches its 25-second budget, the page shows a partial-data notice and marks the cost as partial.
- Cost follows the console display convention: Design Plan records use the list price (`listChargedUsd`, falling back to `amountUsd`), pay-as-you-go records use the charged `amountUsd`. Total tokens follow the summary convention (`inputTokens + outputTokens`, where `inputTokens` already includes cache reads and writes). Records outside the selected day range are excluded from model, cost and daily totals. Day buckets and displayed times use the daemon host's time zone.
- The usage page renders at most 7 models plus an aggregated **Other models** row in the chart, caps the model details table at the top 100 models by cost, and reveals the latest 200 loaded records 40 at a time as you scroll.

中文补充：设置页不允许添加重复的控制台会话；如果设置文件里已经存在重复会话，只使用第一条，其余会被忽略，不会导致所有账号消失。记录超过加载上限或刷新达到时间预算时，页面会显示数据不完整提示；费用、图表和明细只覆盖已加载的记录。图表最多显示 7 个模型加“其他模型”，按模型明细表最多显示费用前 100 个模型，最新 200 条用量记录随滚动每次加载 40 条。日期和时间按 daemon 主机时区显示。

## Data and permissions / 数据与权限

- The Cookie header is stored in the daemon host's plugin settings file `$PASEO_HOME/plugin-settings/opendesign-multi-usage/accounts.json` and is masked in the settings UI. Paseo's settings API shares host-scoped settings with authorized clients so the settings page can render and edit them; restrict access to the host and its `$PASEO_HOME` directory. The Cookie is not written to usage report inputs or logs; report inputs carry only the account ID and a 12-character SHA-256 fingerprint.
- Requests go only to `https://amr-api.open-design.ai`, with the Cookie as the `Cookie` header, `Origin: https://open-design.ai`, and the workspace ID in `x-vela-workspace-id`. Redirects are not followed (`redirect: "error"`). Upstream JSON bodies are capped at 2 MiB and wall-clock refresh budgets at 25 seconds.
- The usage page runs its requests on the daemon host through plugin RPC; RPC results contain workspace usage data only, never the Cookie. The usage page's account list is fetched by a separate RPC that returns account IDs, labels and a 12-character SHA-256 session fingerprint, not cookies.
- The plugin reads no other local files, starts no subprocesses, and has no runtime npm dependencies.
- Paseo's client polls usage about every five minutes while the sidebar summary is visible; the plugin caches upstream results for one minute for the Usage cards.
- The OpenDesign Usage page keeps a bounded in-memory cache only: up to 8 account/range entries in the daemon (LRU, invalidated when that account's Cookie changes) and up to 8 entries in the client process, keyed by account, session fingerprint and range so a Cookie change never reuses old data. Nothing is written to disk; failed refreshes never replace cached data.
- When the page opens or the account/range changes, it shows cached data immediately (client cache, then daemon cache) and refreshes in the background with a small **Updating…** chip; **Refresh** forces another background refresh while keeping the current data visible. Identical in-flight requests are coalesced.

## Development / 开发

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
```

Load the local plugin folder / 本地加载插件目录：

```sh
paseo plugin install /absolute/path/to/opendesign-multi-usage
paseo plugin reload opendesign-multi-usage
```

CI runs typecheck and tests under `UTC` and `America/Los_Angeles` (`.github/workflows/ci.yml`).

## Repository / 仓库

Source / 源码：`https://github.com/leonaii/opendesign-multi-usage`

Current version / 当前版本：`0.3.1`. This repository is the public source for the plugin.
