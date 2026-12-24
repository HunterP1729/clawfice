# Hermes, Codex and OpenClaw

These agents appear in the same office as Claude Code, with proof of done, the review desk, clash
warnings and handoff checks.

| Agent | How it connects | Tested with |
| --- | --- | --- |
| Hermes | Python plugin | Hermes 0.23.0: its real plugin loader, hooks and tools. Not yet a full session with a model |
| Codex | Hooks in `hooks.json` | Example events written from its docs. Not yet a real Codex |
| OpenClaw | Gateway plugin | Example events written from its docs and types. Not yet a real OpenClaw |

If Codex or OpenClaw behaves differently from its docs, please open an issue.

## Install

```sh
npm run agents:install -- hermes      # or codex, or openclaw
npm run agents:status
```

Add `--dry-run` to see what would change without writing anything. The installer asks first and
copies the agent's configuration to `~/.agent-office-3d/backups/`.

- **Hermes:** copies a plugin to `<Hermes home>/plugins/clawfice` and runs
  `hermes plugins enable clawfice --no-allow-tool-override`. Start a new session afterwards. When
  Hermes saves its `config.yaml` it may also reformat it and write out some of its own defaults.
- **Codex:** adds background hooks to `~/.codex/hooks.json` (or `$CODEX_HOME`), next to yours.
  **Then open `/hooks` in Codex and trust them.** Codex ignores them until you do.
- **OpenClaw:** copies a plugin to `~/.agent-office-3d/openclaw-plugin` and runs
  `openclaw plugins install --link <folder> --force`. OpenClaw asks you to allow conversation
  access. It is used to see that a turn ended and whether the last message says tests pass.

After updating Clawfice, run the same command again to update the copy.

## Uninstall

```sh
npm run agents:uninstall -- hermes    # leave the name out to disconnect all of them
```

`npm run uninstall` disconnects them too. Only what the installer added is removed.

To pause without uninstalling, set `AGENT_OFFICE_DISABLED=1` in the agent's environment. When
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
- Its docs don't say that tool events name the subagent they belong to. A subagent's edits and tests
  may be shown on the lead.
- Web searches run by OpenAI don't trigger hooks.
- Hooks run in the background, so two events close together can arrive in the wrong order.

**OpenClaw**
- Waiting for an approval is not shown: there is no event for it that only watches.
- If you don't allow conversation access, agents never show as done and get no proof or review item.
