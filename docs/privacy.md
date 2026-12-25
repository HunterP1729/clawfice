# Privacy

**Short version:** Clawfice has no telemetry, no analytics, no accounts and no cloud. Data
from your agents goes from a hook process on your machine to a service on your machine
(`127.0.0.1`) and to a browser tab on your machine. Nothing is sent to the internet — not to the
author, not to Anthropic, not to anyone. The one exception is the [agent chat](agent-chat.md), which is
off by default: the messages you type there go to Claude Code and from there to Anthropic.

This page describes the Claude Code hook. The Hermes, Codex and OpenClaw integrations use the same
whitelist; [other-agents.md](other-agents.md) lists what differs.

## What the hook reads and what it sends

Claude Code passes each hook a JSON document on stdin. That document can contain sensitive data
(your prompt, tool inputs such as commands and file contents, tool outputs, the last assistant
message, transcript paths). The hook **whitelists** a few fields, validates each one (type,
characters, length) and drops everything else **before** anything leaves the process.

### Sent to `127.0.0.1` only

| Field | Content |
| --- | --- |
| `hook_event_name` | e.g. `PreToolUse` |
| `session_id` | Claude Code session id |
| `cwd` | Project folder path. Stays on your machine; the UI shows only the folder name |
| `agent_id`, `agent_type` | Only for events inside a subagent |
| `tool_name`, `tool_use_id` | e.g. `Bash`, `Read`, `mcp__github__create_issue` |
| `source`, `reason` | Category words only (`startup`, `prompt_input_exit`, …); free text is rejected |
| `notification_type` | e.g. `permission_prompt` |
| `permission_mode`, `is_interrupt`, `model` | Short metadata |
| `session_title` | Session title if Claude Code provides one, cut at 80 characters |
| `error_kind` | `StopFailure`: Claude Code's error category. `PostToolUseFailure`: a coarse **local** classification (`not_found`, `permission`, `timeout`, `interrupted`, `invalid_input`, `other`) |
| `tool_detail` | Only for the `Agent` / `Task` tool: the subagent `description` (max 100 chars) and `subagent_type`. Optionally a file **base name** (see below) |
| `tool_detail.file_keys` | Only after a completed `Edit`, `MultiEdit`, `Write` or `NotebookEdit`, or a shell command for which Claude Code reports changed files: a keyed hash of each file path (see *Collision radar* below) |
| `tool_detail.tree_key` | With file keys and test results: a keyed hash of the git worktree folder, so work in separate worktrees can be told apart |
| `claims_tested` | At the end of a turn, or with a message to another agent: `true` when it says that tests pass, otherwise left out. The message is read inside the hook and dropped |
| `tool_detail.edited` | `code` or `docs`: what kind of file those calls changed |
| `tool_detail.check` | After a shell command that runs tests, a type check, a linter or a build: which of these it was and `passed`, `failed` or `unclear`. The command and its output are read inside the hook and dropped |
| `tool_detail.to` | Name or id of the agent a message was sent to |
| `tool_detail.launched_id`, `tool_detail.agent_name` | Id and name of a newly started named subagent |
| `ideas`, `tool_detail.summary` | Only with `shareIdeas` (see *Opt-in: ideas* below) |

### Never sent

- your prompts;
- tool inputs: commands, file paths and contents, edits, search patterns, URLs, MCP arguments;
- tool outputs and responses;
- assistant messages and notification messages (except `IDEA:` lines, if you opt in);
- transcript paths;
- raw error messages (only the category above).

### Opt-in: file names

With `"shareFileNames": true` in `~/.clawfice/config.json`, the hook also sends the **base
name** (e.g. `app.ts`, never the folder) of files used by `Read`, `Edit`, `MultiEdit`, `Write`
and `NotebookEdit`. It is **off** by default.

### Opt-in: ideas

With `"shareIdeas": true`, the hook also sends the lines an agent deliberately starts with `IDEA:`
in its final message or in a message to another agent (up to 5, max 140 characters each), and the
short `summary` of messages between agents (max 100 characters). The rest of the message is never
sent. It is **off** by default; without it, speech bubbles only say what kind of talk it is, plus
the subagent task title.

### Collision radar: file keys

To tell you that two agents changed the same file, the office must recognise a file without
learning its path. The hook computes an HMAC-SHA256 of the path, keyed with your local token, and
sends 32 hex characters of it. Equal keys mean the same file; the path is not sent. Someone who
already has both your token and a guess of the path could confirm the guess, so keep the token
private. Keys stay in the service's memory; your own
browser gets them from the local service only when it opens a replay or shows what you missed.

This is **on** by default. Set `"collisionRadar": false` in `~/.clawfice/config.json` to
send no file or worktree keys.

### Stuck detector: call keys

To notice an agent repeating itself, the hook sends an HMAC-SHA256 of each shell, file, search and
web call (tool and input), keyed with your local token, 32 hex characters long. The command, path
or query is not sent. As with file keys, someone who has your token and guesses the exact input
could confirm the guess. Keys stay in the service's memory; your own
browser gets them from the local service only when it opens a replay or shows what you missed.

This is **on** by default. Set `"stuckDetector": false` in `~/.clawfice/config.json` to send
no call keys; repeated calls are then no longer noticed, while the other signs still are.

## What the service keeps

- Agent state and a short activity list **in memory only**. Nothing is written to disk; stopping
  the service forgets everything.
- For the replay, the events of up to the last 24 hours, with the same fields as above and also in
  memory only. Your browser fetches them when you open a replay.
- `--verbose` logs event kinds and counts, never contents. The token is never printed.
- `~/.clawfice/` contains your config (port, token), the copied hook script, backups of
  settings files we modified and the list of places where hooks were installed.

## The browser app

- All JavaScript, CSS, fonts (Space Grotesk, JetBrains Mono) and 3D content are bundled. There are
  no CDN requests, remote fonts, remote models or HDR environments.
- Settings (quality, animations…), what you marked as reviewed, your results with the Mole
  and when you last looked are stored in your browser's `localStorage`.
- In live mode the app only talks to the local service (`/ws` on the same origin).
- The project folder path is used locally for grouping; the UI shows only the folder name by default.

## Demo mode and the hosted website

- Demo mode is a simulator that runs entirely in your browser; its data is fake and always labeled
  **"DEMO MODE — SIMULATED DATA"**.
- The GitHub Pages site (`https://hunterp1729.github.io/clawfice/`) is a static demo-only
  build. It has no backend, never connects to a local service and contains no analytics. GitHub
  itself, as the host, may keep standard server logs under
  [GitHub's privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).

## Costs

Clawfice is free and uses no AI tokens, unless you turn on the [agent chat](agent-chat.md): its answers come
from Claude Code and count towards your usage. Your Claude Code
usage is billed by Anthropic exactly as it would be without Clawfice.

## Verifying

Everything above is in the source:

- whitelist and sanitizing: [`integrations/claude-code/hook.mjs`](../integrations/claude-code/hook.mjs)
  (`sanitizePayload`);
- re-validation: [`server/adapters/claude-code/normalize.ts`](../server/adapters/claude-code/normalize.ts);
- tests with real, anonymized payloads: [`tests/`](../tests/).

Run the hook by hand with `CLAWFICE_DEBUG=1` to see what it does (diagnostics never include
payload contents) — see [troubleshooting.md](troubleshooting.md#hooks-run-but-no-events-arrive).
