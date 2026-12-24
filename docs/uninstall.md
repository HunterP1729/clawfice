# Uninstall

Clawfice only touches these things on your machine:

1. **Hook entries** in the Claude Code settings files you chose (user and/or project scope).
2. **Its data folder**, `~/.clawfice/` (or `$CLAWFICE_HOME`): `config.json` (port and
   token), `bin/claude-code-hook.mjs`, `backups/`, `installations.json`.
3. **The cloned repository** folder.
4. **Hermes, Codex or OpenClaw**, if you connected them: a plugin or hook entries ([see below](#hermes-codex-and-openclaw)).

## Remove everything (recommended)

From the repository folder:

```bash
npm run uninstall
```

It:

- finds every settings file where Clawfice hooks were installed (tracked in
  `~/.clawfice/installations.json`, plus your user settings);
- **backs up** each file to `~/.clawfice/backups/` before changing it;
- removes **only** hook handlers whose command ends with `--clawfice`, and drops a matcher
  group, event list or `hooks` object only if our removal left it empty — your own hooks and other
  settings keep their values and key order. The file is rewritten as 2-space JSON with LF line
  endings, so custom whitespace is normalized (and an empty `"hooks": {}` you had before is
  dropped). Use the backup in `~/.clawfice/backups/` for a byte-exact restore;
- deletes the copied hook script;
- asks before deleting the data folder (keep it if you want the backups).

Also delete the data folder (config, token, backups) without asking:

```bash
npm run uninstall -- --purge-data
```

Non-interactive: add `--yes`.

Finally, stop `npm start` if it is running and delete the cloned folder.

## Remove only the hooks

Keep the app (for demo mode, for example) but stop receiving Claude Code events:

```bash
npm run hooks:uninstall                                        # everywhere they were installed
npm run hooks:uninstall -- --scope user                        # only ~/.claude/settings.json
npm run hooks:uninstall -- --scope project --project ../my-app # only one project
npm run hooks:uninstall -- --purge                             # also delete the copied hook script
```

Check the result:

```bash
npm run hooks:status
```

Already running Claude Code sessions keep the hooks they loaded at startup until they are
restarted. Because the service is no longer running (or the hook script is gone), those hooks do
nothing in the meantime — they never block Claude Code.

## Temporarily disable instead

Set `CLAWFICE_DISABLED=1` in the environment that launches Claude Code; the hook exits
immediately. Unset it to re-enable.

## Manual removal

If the repository is already gone:

1. Open your Claude Code settings file(s):
   - user: `~/.claude/settings.json` (or `$CLAUDE_CONFIG_DIR/settings.json`)
   - project: `<project>/.claude/settings.local.json` or `<project>/.claude/settings.json`
2. Inside `"hooks"`, delete every handler whose `"command"` contains `clawfice`. Remove an
   event list only if it becomes empty. Keep the file valid JSON.
3. Delete `~/.clawfice/` (Windows: `%USERPROFILE%\.clawfice`).

```powershell
# Windows PowerShell
Remove-Item -Recurse -Force "$HOME\.clawfice"
```

```bash
# macOS / Linux / Git Bash
rm -rf ~/.clawfice
```

## Restoring a backup

Backups are named `<ISO timestamp>-<original path with separators replaced>.json` in
`~/.clawfice/backups/`. To restore, copy one back over the original settings file. A
`*.missing.json` marker means the file did not exist before Clawfice created it — restoring
means deleting that file.

## Hermes, Codex and OpenClaw

`npm run uninstall` disconnects these too. For one of them only:

```sh
npm run agents:uninstall -- hermes   # or codex, or openclaw
```

See [other-agents.md](other-agents.md).
