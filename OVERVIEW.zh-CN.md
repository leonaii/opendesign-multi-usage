OpenDesign Multi Usage 为 Paseo 带来 OpenDesign 用量能力。它在 Paseo 的 Usage 视图、侧栏摘要和输入框上下文弹窗中显示 OpenDesign 的套餐用量与钱包余额，每个 OpenDesign Cloud 控制台会话显示为独立账号卡片。插件还提供 OpenDesign 用量页面，展示用量明细、Token 统计、按模型分布和每日趋势，并提供账号设置页面。

![输入框上下文弹窗中的 OpenDesign 用量](https://raw.githubusercontent.com/leonaii/opendesign-multi-usage/main/assets/screenshot-context-usage-zh.png)

![Paseo 使用情况中的 OpenDesign 卡片](https://raw.githubusercontent.com/leonaii/opendesign-multi-usage/main/assets/screenshot-usage-popover-zh.png)

## 设置

需要 daemon 和 app 均为 Paseo 0.22.4 或更新版本。daemon 主机支持 Windows、macOS 和 Linux，没有单独的构建或运行时安装步骤。

在浏览器中登录 open-design.ai/cloud，打开开发者工具的 Network 面板并刷新页面，任选一条发往 amr-api.open-design.ai 的请求，复制它的 Cookie 请求头。然后打开 设置 → 插件 → OpenDesign Multi Usage，添加账号，粘贴 Cookie 请求头并保存。需要对多个控制台会话分别操作一次。打开 Usage 或侧栏用量摘要并点击 Refresh，或运行 `paseo usage ls --refresh`，即可获取当前数据。

用量接口只认可控制台网页登录会话，不接受 sk-amr 这类 OpenDesign API Key。会话会随浏览器登录过期；当卡片提示会话被拒绝时，从浏览器重新复制新的 Cookie 请求头并在插件设置中更新账号。

## 展示内容

- 用量卡片：显示控制台返回的全部生效 Design Plan 窗口，包括已用百分比、额度和重置时间；有数据时同时显示工作区钱包余额。每个配置的控制台会话在 OpenDesign 下显示为独立账号卡片。
- OpenDesign 用量页面：包含请求数、Tokens、估算费用和活跃模型等概览卡片，按模型堆叠的每日分布图，每日 Token 趋势，按模型明细表以及最近用量记录。支持切换已配置账号和 7 天 / 30 天范围。
- 账号设置：可以添加、编辑或移除控制台会话，保存后 Cookie 会遮挡显示；不允许添加重复会话。

用量页面每次刷新最多加载 1,000 条明细（最多 20 页 × 50 条）用于图表和表格，列表显示最新 200 条记录。记录超过加载上限或刷新达到时间限制时，页面会显示数据不完整提示。概览中的请求数和 Tokens 来自控制台汇总接口。所选日期范围之外的记录会从模型、费用和每日统计中排除。日期和时间按 daemon 主机时区显示。数据源为控制台 postgres 的工作区只保留 7 天数据，选择 30 天时会回退为 7 天并给出提示。

## 缓存加载与刷新

重新打开页面或切换账号、范围时，会先立即显示上次加载的数据，并在后台更新。点击刷新按钮会在保留当前视图的情况下再次请求更新。刷新失败时保留上次数据，并显示提示和重试按钮。

页面只使用有上限的内存缓存，不会把用量缓存写入磁盘；刷新失败也不会覆盖已缓存数据。Paseo 侧栏摘要在可见时大约每 5 分钟轮询一次，Usage 卡片会缓存成功结果 1 分钟。Usage 中的刷新和 `paseo usage ls --refresh` 会强制发起新请求。

## 数据与权限

每个控制台 Cookie 请求头保存在 daemon 主机的插件设置文件中（位于 `$PASEO_HOME/plugin-settings/opendesign-multi-usage/`），并在设置界面中遮挡显示。Paseo 会把 host 范围的设置提供给有权限的客户端，用于显示和编辑设置页；请限制主机和 `$PASEO_HOME` 目录的访问权限。Cookie 不会写入报告或日志；报告输入只包含账号 ID 和 12 位 SHA-256 指纹。

插件只请求 `https://amr-api.open-design.ai`：当前工作区、Design Plan 用量、钱包余额、用量汇总和用量记录。请求会携带 Cookie 请求头、`Origin: https://open-design.ai`，并把工作区 ID 放在 `x-vela-workspace-id` 中。不跟随重定向。用量页面通过插件 RPC 在 daemon 主机上发起这些请求；RPC 返回数据只包含工作区用量，不包含 Cookie。账号列表 RPC 返回账号 ID、名称和会话指纹，不返回 Cookie。

插件不读取其他本地文件，不启动子进程，没有运行时 npm 依赖，也不需要构建步骤。上游响应和数组有大小限制，刷新有时间上限。

## 限制

- 只读取每个控制台会话的当前活动工作区。在 OpenDesign Cloud 切换工作区会改变下次刷新读取的内容。
- Design Plan 用量仅在个人工作区可用。如果当前活动工作区不是个人工作区，账号会提示 Design Plan 用量仅在个人工作区可用。
- 没有生效 Design Plan 的套餐只会显示钱包余额；接口未返回余额时显示无可用额度的提示。
- 用量页面需要工作区成员具备查看用量的权限；没有权限时会提示当前工作区无法查看用量明细。
- 费用口径与控制台一致：Design Plan 记录按原价，按量付费记录按实付金额。时间范围内记录超过 1,000 条时，费用和图表只覆盖已加载的记录，页面会显示数据不完整提示。
- 图表最多显示 7 个模型加“其他模型”聚合行，按模型明细表最多显示费用前 100 个模型，用量明细列表显示最新 200 条已加载记录，并在滚动时每次追加 40 条。
- 控制台 Cookie 以明文保存在 daemon 主机的插件设置文件中，请用操作系统账号权限保护 `$PASEO_HOME`。
- 设置页、账号卡片和用量页面只使用 Paseo 内置组件，界面仅提供英文和简体中文翻译。
