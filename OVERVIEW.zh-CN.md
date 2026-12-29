OpenDesign Multi Usage 在 Paseo 的 Usage 视图和侧栏摘要中，分别显示一个或多个 OpenDesign Cloud 控制台会话的 Design Plan 计划用量与钱包余额。每个账号在 OpenDesign 下显示自己的卡片。插件还提供一个账号设置页、侧栏顶部的 **OpenDesign 用量** 菜单和整页的用量明细与统计页面。

## 用量页面

侧栏顶部的 **OpenDesign 用量** 菜单（也可以在命令中心打开）会为所选账号和 7 天 / 30 天范围打开一个页面，包含：

- 概览卡片：请求数、总/输入/输出/缓存读取/缓存写入 Tokens、估算费用和活跃模型数。
- 按模型用量分布：每日按模型堆叠图，支持 总量 / 输入 / 输出 / 缓存 切换，并列出各模型总量和占比。
- 每日趋势（总 Tokens）：可点击的每日柱状图，下方显示所选日期的摘要。
- 按模型明细：每个模型的请求数、Tokens 与费用表格，按费用从高到低排序。
- 用量明细：最新的调用记录，包含时间、模型、Tokens、计费类型和费用；最多显示最新 200 条，每次可再展开 50 条。

页面通过插件 RPC 在 daemon 主机上调用控制台自己的用量记录接口。每次刷新最多拉取 1,000 条明细（最多 20 页 × 50 条）用于模型和每日统计；概览中的请求数和 Tokens 来自汇总接口。记录超过加载上限或刷新达到时间预算时页面会显示数据不完整提示。所选日期范围之外的记录会从模型、费用、明细和每日统计中排除，日期分桶和显示时间按 daemon 主机时区。整次刷新受 25 秒截止时间约束。数据源为 `postgres` 的工作区只保留 7 天数据，选择 30 天时会回退为 7 天并给出提示。页面需要工作区成员具备查看用量的权限，没有权限时会提示无法查看。

## 缓存与刷新

页面只使用有上限的内存缓存：客户端进程最多保留 8 个按账号、会话指纹和范围区分的结果；daemon 最多保留 8 个最近账号/范围结果（LRU，对应账号的 Cookie 变化时失效）。不会写入磁盘，刷新失败也不会覆盖已缓存数据。

打开页面或切换账号/范围时，会先立即显示缓存数据（优先客户端缓存，其次 daemon 缓存），并显示小型 **更新中…** 状态标签，同时在后台刷新。**刷新** 按钮会在保留当前数据的前提下再次后台刷新；相同的并发 RPC 会合并。刷新失败时保留上次数据，并显示提示和重试按钮。无数据、无权限、会话失效或未配置账号等情况会显示友好的状态卡片和对应操作。

## 设置

需要 daemon 和 app 均为 Paseo 0.22.4 或更新版本。daemon 主机支持 Windows、macOS 和 Linux；没有单独的构建或运行时安装步骤。

在浏览器中登录 open-design.ai/cloud，打开开发者工具的 Network 面板并刷新页面，任选一条发往 amr-api.open-design.ai 的请求，复制它的 Cookie 请求头。然后打开 设置 → 插件 → OpenDesign Multi Usage，添加账号，粘贴该 Cookie 请求头并保存。需要对多个控制台会话分别操作一次。打开 Usage 或侧栏用量摘要并点击 Refresh 获取当前额度，也可以运行 `paseo usage ls --refresh`。

用量接口只认可控制台网页登录会话，不接受 sk-amr 这类 OpenDesign API Key。会话会随浏览器登录过期；当卡片提示会话被拒绝时，从浏览器重新复制新的 Cookie 请求头并在插件设置中更新账号。

Design Plan 用量按会话当前活动工作区读取，且只支持个人工作区。如果当前活动工作区不是个人工作区，账号会提示 Design Plan 用量仅在个人工作区可用。钱包余额是附加信息；读取失败时计划窗口仍会显示。

## 数据与网络

- 每个控制台 Cookie 请求头保存在 daemon 主机的插件设置文件 `$PASEO_HOME/plugin-settings/opendesign-multi-usage/accounts.json` 中，并在设置界面中遮挡显示。Cookie 不会写入报告或日志；报告输入只包含账号 ID 和 12 位 SHA-256 指纹。Paseo 的设置接口会把 host 范围的设置提供给有权限的客户端用于显示和编辑设置页；请限制主机和 `$PASEO_HOME` 目录的访问权限。
- 插件会请求 `https://amr-api.open-design.ai/api/v1/workspaces/current`，然后请求 `https://amr-api.open-design.ai/api/v1/workspaces/{workspaceId}/billing/coding-plan-usage` 和 `https://amr-api.open-design.ai/api/v1/workspaces/{workspaceId}/wallet/balance`，请求头携带 Cookie、`Origin: https://open-design.ai` 和放在 `x-vela-workspace-id` 中的工作区 ID。用量页面还会以相同的请求头（附加 `limit`、`cursor`、`from` 查询参数）请求 `https://amr-api.open-design.ai/api/v1/workspaces/{workspaceId}/billing/usage/summary` 和 `https://amr-api.open-design.ai/api/v1/workspaces/{workspaceId}/billing/usage`。不跟随重定向。不会向其他地址发送数据。
- 用量页面通过插件 RPC 在 daemon 主机上发起这些请求；RPC 返回数据只包含工作区用量，不包含 Cookie。用量页面的账号列表 RPC 返回账号 ID、名称和 12 位会话指纹，不返回 Cookie。
- 上游 JSON 响应限制为 2 MiB，数组和字符串有长度上限；单次请求超时为 8–15 秒（按接口不同），用量明细整次刷新受 25 秒截止时间约束；相同的并发用量明细请求会合并。
- 插件不读取其他文件，不启动子进程，没有运行时 npm 依赖，也不需要构建步骤。

## 刷新时机

Paseo 客户端约每 5 分钟在侧栏显示用量摘要时轮询一次。本用量源会把成功结果缓存 1 分钟，因此重新打开 Usage 或点击 Refresh 可以更快拿到最新数据。Usage 中的 Refresh 和 `paseo usage ls --refresh` 始终会强制请求。

## 限制

- 只读取每个控制台会话的当前工作区；在 OpenDesign Cloud 切换工作区会改变下次刷新读取的内容。
- 没有生效 Design Plan 的套餐只会显示钱包余额；接口未返回余额时显示无可用额度的提示。
- 用量页面显示的是会话当前活动工作区的数据。费用按已加载的明细记录汇总（口径与控制台一致：Design Plan 按原价，按量付费按实付金额）；时间范围内记录超过 1,000 条时，页面会显示数据不完整提示，模型和每日图表也只覆盖已加载的记录。
- 图表最多显示 7 个模型加“其他模型”聚合行，按模型明细表最多显示费用前 100 个模型，用量明细列表展示最新 200 条已加载记录，并在滚动时每次追加 40 条。
- 时间戳落在所选 7 天或 30 天日期轴之外的记录会从模型、费用、明细和每日统计中排除，使各区块描述同一批记录。日期分桶和显示时间按 daemon 主机时区。
- 控制台 Cookie 以明文保存在 daemon 主机的插件设置文件中；请用操作系统账号权限保护 `$PASEO_HOME`。
- 设置页、账号卡片和用量页面只使用 Paseo 内置组件，界面仅提供英文和简体中文翻译。
