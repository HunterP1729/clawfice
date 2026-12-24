# Hermes, Codex and OpenClaw

These agents appear in the same office as Claude Code, with proof of done, the review desk, clash
warnings and handoff checks.

| Agent | How it connects | Tested with |
| --- | --- | --- |
| Hermes | Python plugin | Hermes 0.23.0 |
| Codex | Hooks in `hooks.json` | Codex 0.180.0 (`codex exec` and app server) |
| OpenClaw | Gateway plugin | OpenClaw 2026.12.20 |

Each was run for real on Windows with a scripted stand-in for the AI model: read a file, run a failing
test, fix the code, run the test again, hand a task to a subagent, finish. With Codex (and Claude Code)
that includes an approval and an interrupt. Approvals and interrupts in Hermes and OpenClaw, compaction
and long sessions have only been checked with example events. If something looks wrong, please open an
issue.

You can repeat this. It needs no account, costs nothing and leaves your own settings alone:

```sh
npm run test:agents                 # the agents you have installed
npm run test:agents -- --install    # the newest Claude Code, Codex and OpenClaw, in a temporary folder
```

A Codex command you approved is shown as **waiting** until it finishes: Codex does not say when you
answered.

**Other agents** (Gemini CLI, OpenCode, Cursor and so on) are not supported yet. See
[adapters.md](adapters.md) to add one.

## Install

```sh
npm run agents:install -- hermes      # or codex, or openclaw
npm run agents:status
```

Add `--dry-run` to see what would change without writing anything. The installer asks first and
copies the agent's configuration to `~/.clawfice/backups/`.

- **Hermes:** copies a plugin to `<Hermes home>/plugins/clawfice` and runs
  `hermes plugins enable clawfice --no-allow-tool-override`. Start a new session afterwards. When
  Hermes saves its `config.yaml` it may also reformat it and write out some of its own defaults.
- **Codex:** adds background hooks to `~/.codex/hooks.json` (or `$CODEX_HOME`), next to yours.
  **Then open `/hooks` in Codex and trust them.** Codex ignores them until you do.
- **OpenClaw:** copies a plugin to `~/.clawfice/openclaw-plugin` and runs
  `openclaw plugins install --link <folder> --force`. OpenClaw asks you to allow conversation
  access. It is used to see that a turn ended and whether the last message says tests pass.

After updating Clawfice, run the same command again to update the copy.

## Uninstall

```sh
npm run agents:uninstall -- hermes    # leave the name out to disconnect all of them
```

`npm run uninstall` disconnects them too. Only what the installer added is removed.

To pause without uninstalling, set `CLAWFICE_DISABLED=1` in the agent's environment. When
Clawfice is not running, events are dropped and the agent carries on as usual.

## What is sent

The same fields as for Claude Code, to `127.0.0.1` only: session and agent ids, the project folder,
model, tool names, how a call ended, keyed hashes of files and repeated calls, and yes/no facts such
as "a test passed" or "the last message says tests pass". See [privacy.md](privacy.md).

Prompts, commands, file contents, output, error texts, goals given to subagents and their summaries
are looked at on your computer, inside the hook, and not sent. OpenClaw session keys can contain a
phone number or chat name, so a hash is used as the id.

## What each one can't show

**Hermes**
- With `plugins.isolation: host`, plugins run in a process of their own and can't see which folder a
  session works in. The project may then be wrong.
- Commands moved to the background count as `unclear`, not as passed.

**Codex**
- Web searches run by OpenAI don't trigger hooks.
- Tool hooks run in the background, so two events close together can arrive in the wrong order. Codex
  waits for the hook (about 0.1 s) only when a turn, subagent or session ends.

**OpenClaw**
- Waiting for an approval is not shown: there is no event for it that only watches.
- If you don't allow conversation access, agents never show as done and get no proof or review item.
