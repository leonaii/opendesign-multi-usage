OpenDesign Multi Usage 在 Paseo 的 Usage 视图和侧栏摘要中，分别显示一个或多个 OpenDesign Cloud 控制台会话的 Design Plan 计划用量与钱包余额。每个账号在 OpenDesign 下显示自己的卡片。插件还提供一个账号设置页。

## 设置

需要 daemon 和 app 均为 Paseo 0.22.4 或更新版本。daemon 主机支持 Windows、macOS 和 Linux；没有单独的构建或运行时安装步骤。

在浏览器中登录 open-design.ai/cloud，打开开发者工具的 Network 面板并刷新页面，任选一条发往 amr-api.open-design.ai 的请求，复制它的 Cookie 请求头。然后打开 设置 → 插件 → OpenDesign Multi Usage，添加账号，粘贴该 Cookie 请求头并保存。需要对多个控制台会话分别操作一次。打开 Usage 或侧栏用量摘要并点击 Refresh 获取当前额度，也可以运行 `paseo usage ls --refresh`。

用量接口只认可控制台网页登录会话，不接受 sk-amr 这类 OpenDesign API Key。会话会随浏览器登录过期；当卡片提示会话被拒绝时，从浏览器重新复制新的 Cookie 请求头并在插件设置中更新账号。

Design Plan 用量按会话当前活动工作区读取，且只支持个人工作区。如果当前活动工作区不是个人工作区，账号会提示 Design Plan 用量仅在个人工作区可用。钱包余额是附加信息；读取失败时计划窗口仍会显示。

## 数据与网络

- 每个控制台 Cookie 请求头保存在 daemon 主机的插件设置文件 `$PASEO_HOME/plugin-settings/opendesign-multi-usage/accounts.json` 中，并在设置界面中遮挡显示。Cookie 不会写入报告或日志；报告输入只包含账号 ID 和 12 位 SHA-256 指纹。
- 插件会请求 `https://amr-api.open-design.ai/api/v1/workspaces/current`，然后请求 `https://amr-api.open-design.ai/api/v1/workspaces/{workspaceId}/billing/coding-plan-usage` 和 `https://amr-api.open-design.ai/api/v1/workspaces/{workspaceId}/wallet/balance`，请求头携带 Cookie、`Origin: https://open-design.ai` 和放在 `x-vela-workspace-id` 中的工作区 ID。不会向其他地址发送数据。
- 插件不读取其他文件，不启动子进程，没有运行时 npm 依赖，也不需要构建步骤。

## 刷新时机

Paseo 客户端约每 5 分钟在侧栏显示用量摘要时轮询一次。本用量源会把成功结果缓存 1 分钟，因此重新打开 Usage 或点击 Refresh 可以更快拿到最新数据。Usage 中的 Refresh 和 `paseo usage ls --refresh` 始终会强制请求。

## 限制

- 只读取每个控制台会话的当前工作区；在 OpenDesign Cloud 切换工作区会改变下次刷新读取的内容。
- 没有生效 Design Plan 的套餐只会显示钱包余额；接口未返回余额时显示无可用额度的提示。
- 设置页和账号卡片只使用 Paseo 内置组件；界面仅提供英文和简体中文翻译。
