OpenDesign Multi Usage shows the OpenDesign Design Plan usage and wallet balance of one or more OpenDesign Cloud console sessions as separate accounts in Paseo's Usage view and sidebar summary. Each account appears with its own cards under OpenDesign. The plugin adds an Accounts settings page.

## Setup

Requires Paseo 0.22.4 or newer on both the daemon and app. The daemon host can run Windows, macOS or Linux; there is no separate build or runtime installation step.

Sign in to OpenDesign Cloud at open-design.ai/cloud in a browser, open the browser's developer tools on the Network tab, refresh the page, select any request to amr-api.open-design.ai, and copy its Cookie request header. Then open Settings → Plugins → OpenDesign Multi Usage, add an account, paste that Cookie header and save. Repeat for each console session you want to track. Open Usage or the sidebar usage summary and select Refresh to fetch the current quota, or run `paseo usage ls --refresh`.

The usage endpoints accept only the console web session and refuse OpenDesign API Keys such as sk-amr keys. The session expires with the browser login; when the card reports the session as rejected, copy a fresh Cookie header from the browser and update the account in the plugin settings.

Design Plan usage is read for the active personal workspace of the session. If the session's active workspace is not personal, the account reports that Design Plan usage is only available in a personal workspace. The wallet balance is supplemental; if it cannot be read, the plan windows still appear.

## Data and network

- Each console Cookie header is stored in the daemon host's plugin settings file `$PASEO_HOME/plugin-settings/opendesign-multi-usage/accounts.json` and is masked in the settings UI. It is not written to reports or logs; report inputs carry only the account ID and a 12-character SHA-256 fingerprint.
- The plugin requests `https://amr-api.open-design.ai/api/v1/workspaces/current`, then `https://amr-api.open-design.ai/api/v1/workspaces/{workspaceId}/billing/coding-plan-usage` and `https://amr-api.open-design.ai/api/v1/workspaces/{workspaceId}/wallet/balance` with the Cookie header, `Origin: https://open-design.ai` and the workspace ID in `x-vela-workspace-id`. Nothing else is sent over the network.
- The plugin reads no other files and starts no subprocesses. It has no runtime npm dependencies and no build step.

## Refresh behavior

Paseo's client polls usage about every five minutes while the sidebar usage summary is visible. This source caches successful results for one minute, so reopening Usage after a minute or selecting Refresh gets current data sooner. Usage → Refresh and `paseo usage ls --refresh` always force a request.

## Limitations

- Only the active workspace of each console session is read; switching workspaces in OpenDesign Cloud changes what the next refresh reads.
- Plans without an active Design Plan show only the wallet balance, or a no-quota message when no balance is returned.
- The settings page and account cards use built-in Paseo components; the interface is translated for English and Simplified Chinese only.
