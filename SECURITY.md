# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| 0.3.x | Yes |
| < 0.3 (Agent Office 3D) | No |

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Report privately through GitHub Security Advisories:
<https://github.com/HunterP1729/clawfice/security/advisories/new>
(repository → **Security** → **Report a vulnerability**).

Please include:

- affected version / commit, OS, shell and Node.js version;
- a description of the issue and its impact;
- steps to reproduce or a proof of concept (no real tokens, prompts or private code).

You can expect an acknowledgement within **7 days** and a status update at least every **14 days**
until the issue is resolved. Fixes are released as a patch version and credited in the advisory and
[CHANGELOG.md](CHANGELOG.md), unless you prefer to stay anonymous.

## Threat model (summary)

Clawfice is a **single-user, local-only** tool. It receives events from the hooks and plugins of
your agents on the same machine and renders them in a browser tab.

**Assets we protect**

- Your source code, prompts, commands, tool inputs/outputs and assistant messages.
- Your agents' settings files.
- The local ingest token in `~/.clawfice/config.json`.

**Design decisions**

| Threat | Mitigation |
| --- | --- |
| Sensitive data leaking from hooks | The hook whitelists fields and validates each one; prompts, tool inputs/outputs, messages, transcript paths and raw error texts never leave the hook process. The service re-validates everything (defense in depth). |
| Remote access to the service | Binds to `127.0.0.1` by default; non-loopback binds require an explicit `--allow-remote` flag, and even then only requests addressed to loopback names, IP addresses or names listed with `--allowed-host` are accepted (DNS-rebinding protection stays on). |
| Other local processes / web pages posting fake events | Ingest requires the random token (`x-clawfice-token`), generated with `crypto.randomBytes` and stored with `0600` permissions where supported; it is never printed or logged. |
| Drive-by requests from web pages (CSRF) and DNS rebinding | `Host` must be a loopback name with our port; `Origin` is checked against an allow-list for `/api` and `/ws`. |
| Malicious WebSocket clients | Clients can only send `{"type":"ping"}`; nothing sent there is executed. The optional agent chat (off by default) is a separate route with its own token; it runs a read-only `claude` ([details](docs/agent-chat.md)). |
| Floods / oversized payloads | Request body size limits and a rate limiter. |
| Breaking Claude Code | Hooks run in the background (except at the end of a turn or session), capped in time and input size, always exit `0`, never write to stdout. |
| Corrupting Claude Code settings | Atomic writes, a timestamped backup before every change, refusal to write invalid JSON, and uninstall removes only entries carrying the `--clawfice` marker. Values and key order are preserved; the file is rewritten as 2-space JSON, so the backup is the byte-exact copy. |
| Other local accounts tampering with the hook script or token | The data folder defaults to your home directory (`~/.clawfice`), which other accounts cannot write. If you set `CLAWFICE_HOME`, keep it inside your user profile (Windows: e.g. `%LOCALAPPDATA%\clawfice`). A new folder directly under `C:\` lets every signed-in user modify it, including the hook script Claude Code runs as you. |
| Supply chain | Few runtime dependencies, lockfile committed, Dependabot enabled, CI on every PR. |

**Out of scope**

- An attacker who already runs code as your user (they can read the token and your files anyway).
- Exposing the service to a network with `--allow-remote` (not recommended; you accept the risk).
- The hosted GitHub Pages demo: it is static, has no backend and handles no user data.

More context: [docs/privacy.md](docs/privacy.md) and [docs/architecture.md](docs/architecture.md).
