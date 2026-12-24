<div align="center">

<img src="public/favicon.svg" alt="Clawfice logo" width="88" height="88" />

# Clawfice

**Your AI agents. Your virtual office.**

Watch your AI coding agents work as characters in a 3D office, in real time —
driven by real events from Claude Code, Hermes, Codex and OpenClaw, entirely on your own machine.

[![License: MIT](https://img.shields.io/badge/license-MIT-77DD77.svg)](LICENSE)
[![Node >= 20.19](https://img.shields.io/badge/node-%3E%3D20.19-77DD77?logo=node.js&logoColor=white)](https://nodejs.org/)
[![CI](https://github.com/vitormenoli/agent-office-3d/actions/workflows/ci.yml/badge.svg)](https://github.com/vitormenoli/agent-office-3d/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/demo-GitHub%20Pages-77DD77)](https://vitormenoli.github.io/agent-office-3d/)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-77DD77.svg)](CONTRIBUTING.md)

**English** · [Português (BR)](README.pt-BR.md)

[Live demo](https://vitormenoli.github.io/agent-office-3d/) ·
[Quick start](#quick-start) ·
[Claude Code integration](docs/claude-code-integration.md) ·
[Troubleshooting](docs/troubleshooting.md)

</div>

---

![The Clawfice office in demo mode with several Claude Code agents and a subagent](docs/screenshots/office.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/agent-panel.png" alt="Agent detail panel with state, current tool and recent activity" /></td>
    <td width="50%"><img src="docs/screenshots/landing.png" alt="Clawfice landing page" /></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/live-claude-code.jpg" alt="Live mode with a real Claude Code session and three subagents" /><br /><sub><b>Live mode, real data:</b> a real Claude Code 2.1.336 session (main agent + 3 parallel <code>Explore</code> subagents) captured during testing — Portuguese UI.</sub></p>

## What's new in v0.2

- **Walk into the office.** Press **F** (or *Enter the office*) and you become a character
  (labeled **YOU**): walk with **WASD**, look with the mouse, run with **Shift**. Walls, desks and
  furniture block you.
- **See as the agent.** Next to an agent, press **V**: the camera moves into its eyes and its
  monitor shows what it is doing right now — task, tool, file name (only with `shareFileNames`)
  and its activity log. **V** again brings you back.
- **Talk to an agent** *(opt-in)*. Next to an agent, press **E**: ask what it is doing and the
  answer types out in a balloon over its head and in the chat panel; the agent turns to face you.
  Who answers is a **read-only copy of the agent's Claude Code session, with the same memory** —
  nothing you say reaches the agent in the terminal. Off by default, see
  [docs/agent-chat.md](docs/agent-chat.md).
- **"Next versions" board** on the office wall: Antigravity support, other agents, more
  maps (futuristic office, house, spaceship) and floors/rooms by project. See [ROADMAP.md](ROADMAP.md).

Every move between the overview, first person and the agent's eyes is a smooth 0.5 s transition.

## Why

A terminal is great for one agent. When you run several Claude Code sessions, each spawning
subagents, it gets hard to know who is working, who finished and — most importantly — who is
**waiting for you**. Clawfice turns every session and subagent into a character in a cozy
isometric office, so you can tell at a glance.

- **Free and open source** (MIT). Uses **no AI tokens** — it only reads hook events (the optional
  agent chat is the one exception, and it is off by default).
- **Local-first.** No telemetry, no cloud, no account. Nothing leaves your machine.
- **Never slows Claude Code down.** Hooks are async, always exit `0` and never print anything.

## Features

- **Real-time from real hooks** — sessions, prompts, tool calls, permission prompts, notifications,
  subagents and failures, streamed over a local WebSocket.
- **A character per agent and subagent** — each session gets a desk and a color; subagents join
  linked to their parent, with their task title, and leave when they finish.
- **Honest states** — `available`, `working`, `waiting`, `done`, `error`, `disconnected`,
  `unknown`. Errors only come from real failure events; silence becomes `unknown`, never `error`.
- **Collision radar** — when two agents change the same file, a red line links them in the office
  and the sidebar names them. A parent and its own subagent don't count (that is delegation), and
  the link clears after 15 minutes or when an agent leaves. Agents in **separate git worktrees**
  are watched too: nothing is overwritten there, so it shows as a *merge risk* for an hour.
- **A concrete office lit by the sun** — light falls through wells in the roof and follows the time of
  day, and a ticker on the wall shows who is working, waiting or stuck.
- **Stuck detector** — an agent that repeats the same call, keeps failing the same check, piles up
  failures or goes quiet mid-task is flagged *May be stuck*, with the reason, in the office and the
  sidebar.
- **Proof of done** — "done" gets a green tick only when tests passed after the last code change.
  Otherwise a folder on the desk says what is missing: not tested, changed since the last test
  run, tests failed, or result unclear.
- **Handoff check** — when a subagent reports back, its lead sees whether tests back the work up:
  tested, not tested, or *says tests pass, but no passing run was seen*.
- **Review desk** — finished work lands in a tray, riskiest first: failed or missing tests, clashes
  with other agents, unbacked handoffs, many files. Tick it off once you have looked at it.
- **While you were away** — come back after a break and replay the office in 30 seconds. It skips
  the quiet hours and stops at failures, clashes and work nobody tested.
- **A walking orchestrator** — when a session briefs a subagent, messages it or gets its report,
  its character walks to that desk and the talk appears in a speech bubble.
- **Idea hologram** (opt-in) — ideas your agents mark with `IDEA:` float over the office floor and
  are listed in the sidebar.
- **Break area** — agents with nothing to do gather by the couches, ping-pong table, arcades
  and hamster wheel, so you can see at a glance who is free.
- **Time of day** — the office follows your clock from daylight to sunset to a lamp-lit night, or
  stays on the one you pick.
- **Many sessions and projects** — filter by project or session, see who needs attention first.
- **Camera controls** — orbit, zoom, pan, focus a character, follow it around.
- **First person** — walk among your agents, look through their eyes at their live monitor, and
  (opt-in) talk to a read-only copy of them.
- **Demo mode** — a fully client-side simulator, always labeled
  **“DEMO MODE — SIMULATED DATA”**. The hosted site runs demo mode only.
- **English and Português (BR)** across the whole interface.
- **More than Claude Code** — Hermes, Codex and OpenClaw join the same office, with proof of done,
  collisions and handoff checks. Codex and OpenClaw have not been tried in a real session yet. See [docs/other-agents.md](docs/other-agents.md) for how to connect
  them and how far each one has been tested.

## Quick start

Requirements: **Node.js >= 20.19**, **Git**, and **Claude Code >= 2.1** for live mode
(demo mode needs nothing but a browser with WebGL). Running the test suite (`npm test`,
`npm run check`) needs **Node.js 22.22.2+ or 24.15+**.

```bash
git clone https://github.com/vitormenoli/agent-office-3d.git
cd agent-office-3d
npm install
npm run setup
npm start
```

Then open a **new** Claude Code session in any project (`claude`). Your agent walks into the office.

> **Windows:** everything works in PowerShell, Windows Terminal and Git Bash. If PowerShell says
> `npm.ps1 cannot be loaded because running scripts is disabled`, use `npm.cmd` instead
> (`npm.cmd run setup`). See [docs/installation.md](docs/installation.md).

### Updating from v0.1

Stop the service (Ctrl+C), then, inside the `agent-office-3d` folder:

```bash
git pull
npm install
npm start -- --rebuild
```

`--rebuild` makes sure the new version is built. Your hooks and `config.json` stay as they are.

### What `npm run setup` does

1. Checks your Node.js version (>= 20.19).
2. Builds the app and the local service.
3. Creates `~/.agent-office-3d/config.json` with a **random local token** (never printed).
4. Detects Claude Code and **asks** where to install the hooks:
   - **All projects** — your user settings, `~/.claude/settings.json`
   - **One project** — `<project>/.claude/settings.local.json` (personal settings, normally
     git-ignored; the installer does not edit `.gitignore`, so check `git status` if the file is new)
   - **Skip** — install later with `npm run hooks:install`, or only use demo mode
5. **Backs up** the settings file to `~/.agent-office-3d/backups/` before changing anything, and
   only adds entries marked `--agent-office-3d`. Your other settings and hooks keep their values
   and order (the file is rewritten as 2-space JSON, so custom whitespace is normalized).

Non-interactive: `npm run setup -- --yes --scope project --project ../my-app`.

## Usage

| Command | What it does |
| --- | --- |
| `npm start` | Start the local service on `http://127.0.0.1:4317` (loopback only) and open `#/office` |
| `npm run dev` | Development: service with auto-restart + Vite with hot reload on `http://127.0.0.1:5173` |
| `npm run hooks:status` | Where hooks are installed, config path, whether the service answers |
| `npm run hooks:install` | Install hooks (`--scope user\|project`, `--project <dir>`, `--yes`, `--dry-run`) |
| `npm run hooks:uninstall` | Remove only the Clawfice hooks, with backups |
| `npm run uninstall` | Remove everything Clawfice installed (`--purge-data` also deletes `~/.agent-office-3d`) |
| `npm run simulate` | Send clearly **simulated** events to a running service (for testing the UI) |
| `npm test` · `npm run lint` · `npm run typecheck` | Quality checks |
| `npm run build` · `npm run build:pages` | Local build (`dist/`) · GitHub Pages demo build (`dist-pages/`) |
| `npm run check` | Everything above, as CI runs it |

In the office: drag to orbit, scroll to zoom, click a character for details, and use the sidebar to
filter by project or session. The top bar switches between **live** and **demo** mode and holds the
settings (quality, animations, labels, language).

### Controls

| Key | Overview (isometric) | First person |
| --- | --- | --- |
| **F** | Enter the office (first person) | Back to the overview |
| **W A S D** | — | Walk |
| **Mouse** | Drag to orbit, scroll to zoom | Look around (click the office to capture the mouse) |
| **Arrow keys** | Pan the camera | Turn and look up/down |
| **Shift** | — | Run |
| **V** | — | Near an agent: see as the agent · again: back to you |
| **Q / E** | Rotate the camera | **E** near an agent: talk to it (chat panel; **Esc** closes it) |
| **Esc** | Close panels | Close the chat · leave first person |
| **Shift + F** | Full screen | Full screen |
| **[** | Toggle the sidebar | Toggle the sidebar |

## Claude Code integration

Clawfice registers one **async command hook** per lifecycle event (14 events) that runs
`~/.agent-office-3d/bin/claude-code-hook.mjs`. The hook keeps only whitelisted fields and POSTs them
to `http://127.0.0.1:4317/api/events/claude-code` with your local token.

| Hook event | State |
| --- | --- |
| `SessionStart` | available — a character takes a desk |
| `UserPromptSubmit`, `PreToolUse`, `PostToolUse` | working (tool name shown) |
| `SubagentStart` | a new linked character, working |
| `PermissionRequest`, `Notification` (permission / question) | waiting — needs you |
| `Stop`, `SubagentStop` | done → available (finished subagents leave) |
| `PostToolUseFailure` | brief red "tool failed" badge |
| `StopFailure` | error (rate limit, auth, billing, server error) |
| `SessionEnd` | disconnected |
| no events for 5 min while working | unknown — never error |

Full details — events, exact fields, scopes, backups, limitations — in
**[docs/claude-code-integration.md](docs/claude-code-integration.md)**.

## Demo mode

Open **[the hosted demo](https://vitormenoli.github.io/agent-office-3d/)** or, locally,
`http://127.0.0.1:4317/#/office?demo=1`. The simulator runs entirely in your browser using the same
state engine as the service, and every screen shows **DEMO MODE — SIMULATED DATA**. The GitHub Pages
build has no backend and never connects to anything.

## Privacy & security

- **Nothing leaves your machine.** No telemetry, no analytics, no external requests at runtime
  (fonts are bundled, all 3D models are procedural code).
- **Never sent, not even locally:** prompts, tool inputs (commands, file contents, edits, search
  patterns, URLs), tool outputs, assistant/notification messages, transcript paths, raw error texts.
- **Sent to `127.0.0.1` only:** event name, session id, project folder path (the UI shows only the
  folder name), subagent id/type, tool name and tool-use id, category words (source, reason,
  notification type, permission mode), the interrupt flag, the model name, the session title if
  Claude Code provides one (max 80 chars), the subagent task title (max 100 chars), a coarse
  error category, and after a completed edit keyed hashes of the file's path and its git worktree
  (never the path; turn it off with `collisionRadar: false`). Also whether code or docs changed, the
  kind and result of a check ("tests passed", never the command or its output), whether a final
  message says that tests pass (yes or no, never the message), and which agent a message was for.
- **Kept for the replay:** these same events, in the service's memory only, for up to 24 hours. They
  are never written to disk, and stopping the service forgets them.
- **Only with `shareIdeas: true`:** lines an agent starts with `IDEA:` and the short summary of
  messages between agents.
- **Agent chat (opt-in, off by default):** when you turn it on, the messages you type in the
  office go to Claude Code (and from there to Anthropic, like any prompt you type in a terminal).
  A read-only, throwaway copy of the agent's session answers. Never available with
  `--allow-remote`. Details: [docs/agent-chat.md](docs/agent-chat.md).
- The service binds to **127.0.0.1**, requires the **random token** to post events, checks
  **Host** and **Origin** on every request (DNS-rebinding and drive-by protection) and only accepts
  `ping` over the WebSocket.

See [docs/privacy.md](docs/privacy.md) and [SECURITY.md](SECURITY.md).

## Configuration

`~/.agent-office-3d/config.json` (setup writes `version`, `host`, `port` and `token`; add
`shareFileNames`, `shareIdeas` and `chat` yourself to opt in):

```json
{
  "version": 1,
  "host": "127.0.0.1",
  "port": 4317,
  "token": "<random, generated by npm run setup>",
  "shareFileNames": false,
  "collisionRadar": true,
  "stuckDetector": true,
  "shareIdeas": false,
  "testCommands": [],
  "chat": false
}
```

`chat: true` (opt-in) lets you talk to your Claude Code agents from the office (press **E** next to
one). See [docs/agent-chat.md](docs/agent-chat.md) for exactly what runs and the safety rails.

`collisionRadar: false` turns off the file keys behind the collision radar. Turn on
`shareFileNames` if you want the alert to name the file. Known limits: files changed by shell
commands are only seen when the agent's tool reports them, and a merge risk between worktrees clears
after an hour, not when you merge.

`stuckDetector: false` stops the hook from sending the keyed hashes used to notice repeated calls. Run
`npm run hooks:install` again after updating, so the installed hook can send them. *May be stuck* is a
hint, not a verdict: a long build can look like silence.

`testCommands` lists extra commands that count as your tests, e.g. `["npm run check"]`. Common
runners (`npm test`, `vitest`, `pytest`, `cargo test`, `go test`…) are recognised already. A tick
means those tests passed after the last change the office saw, not that the work is correct. Tests
run anywhere in a session count for all its agents, but only for the git worktree they ran in, and
tests run in the background show as unclear.

`shareIdeas: true` (opt-in) fills the idea hologram and shows message summaries in speech bubbles.
Tell your agents about it, for example in `CLAUDE.md`:

```markdown
When you notice an improvement outside the current task, don't build it. End your final message
with a line starting with "IDEA: " that describes it in one short sentence.
```

`shareFileNames: true` (opt-in) also sends the **base name** of files touched by `Read`, `Edit`,
`MultiEdit`, `Write` and `NotebookEdit` (e.g. `app.ts`, never the folder).

| Environment variable | Effect |
| --- | --- |
| `AGENT_OFFICE_PORT` | Override the port (hook and service — set it where Claude Code is launched too) |
| `AGENT_OFFICE_HOME` | Use another data folder instead of `~/.agent-office-3d` (keep it inside your user profile) |
| `AGENT_OFFICE_DISABLED=1` | The hook does nothing — a temporary off switch without uninstalling |
| `AGENT_OFFICE_DEBUG=1` | The hook prints short diagnostics to stderr (never payload contents) |
| `CLAUDE_CONFIG_DIR` | Claude Code's config folder (where user-scope settings live) |

## Uninstall

```bash
npm run uninstall                  # removes Clawfice hooks (with backups) and the hook script
npm run uninstall -- --purge-data  # also deletes ~/.agent-office-3d (config, token, backups)
```

Then delete the cloned folder. Details: [docs/uninstall.md](docs/uninstall.md).

## Troubleshooting

- **Nothing appears:** is `npm start` running? Did you open a **new** Claude Code session? Run
  `npm run hooks:status` and `/hooks` inside Claude Code.
- **Port 4317 in use:** another instance is running, or change `port` in
  `~/.agent-office-3d/config.json` (the hook, the service and the dev proxy all read it).
  `AGENT_OFFICE_PORT` also works, but it must be set in the environment that launches Claude Code
  too — otherwise the hook keeps posting to 4317.
- **Hooks fire but nothing arrives:** `node` must be on the `PATH` of the shell Claude Code uses
  for hooks. Debug with `AGENT_OFFICE_DEBUG=1`.
- **Black screen:** WebGL is disabled — enable hardware acceleration.

More in [docs/troubleshooting.md](docs/troubleshooting.md).

## Architecture

```
Claude Code ──hook (async)──► claude-code-hook.mjs ──POST + token──► local service (127.0.0.1:4317)
                                                                          │ adapter → OfficeEngine
                                                                          ▼
                                       3D office (React Three Fiber) ◄── WebSocket /ws
```

| Path | Role |
| --- | --- |
| `integrations/claude-code/hook.mjs` | Zero-dependency hook script (whitelist + sanitize + POST) |
| `server/` | Local Node service: `node:http` + `ws`, security checks, adapters |
| `server/adapters/` | Provider adapters → `NormalizedEvent` |
| `shared/engine.ts` | `OfficeEngine` state machine, shared by service and browser demo |
| `shared/protocol.ts` | Event, snapshot and WebSocket message types |
| `src/` | React app: landing page, office UI, 3D scene, data sources, i18n |
| `scripts/` | setup, start, dev, hooks installer, uninstall, simulator |

Deep dive: [docs/architecture.md](docs/architecture.md) · adapters: [docs/adapters.md](docs/adapters.md).

## Roadmap

- [x] Claude Code adapter with subagents, 3D office, demo mode, EN/PT-BR (v0.1)
- [x] First person, see as the agent, opt-in chat with a read-only copy of the agent (v0.2)
- [x] Hermes, review desk, handoff check, replay (unreleased)
- [x] Codex and OpenClaw, built from their docs and not yet tried in a real session (unreleased)
- [ ] Google Antigravity, OpenCode and Gemini CLI
- [ ] More maps: futuristic office, house, spaceship
- [ ] Floors per folder, rooms per project — suggested by [@vellosuite](https://github.com/vellosuite) ([#9](https://github.com/vitormenoli/agent-office-3d/issues/9))

The full list, with credits, is in [ROADMAP.md](ROADMAP.md) — and on the board inside the office.

Ideas welcome in [issues](https://github.com/vitormenoli/agent-office-3d/issues).

## Contributing

Contributions of every size are welcome — bugs, adapters, translations, office props, docs.
Read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md), then run
`npm run check` before opening a pull request.

## Acknowledgements

Clawfice is a fork of [Agent Office 3D](https://github.com/vitormenoli/agent-office-3d) by Vitor
Menoli. Its data folder (`~/.agent-office-3d`), hook marker and `AGENT_OFFICE_*` variables keep their
original names, so existing installs go on working.

Conceptually inspired by Claw3D and office-simulation games — with its own
identity; no third-party code or assets were copied. Built with React, three.js, React Three Fiber,
drei, zustand, Tailwind CSS, Vite and ws. Fonts: Space Grotesk and JetBrains Mono (SIL OFL 1.1).
See [ATTRIBUTIONS.md](ATTRIBUTIONS.md).

## Author & community

Agent Office 3D was created by **Vitor Menoli** — [vitormenoli.com](https://vitormenoli.com/) ·
[GitHub @vitormenoli](https://github.com/vitormenoli) ·
[Community Discord](https://discord.gg/bMq8GC7dJV)

If Clawfice is useful to you, a star on GitHub helps a lot.

## License

[MIT](LICENSE) © 2026 Vitor Menoli

Clawfice is an independent open source project, not affiliated with, endorsed or sponsored by
Anthropic. "Claude" and "Claude Code" are trademarks of Anthropic, PBC.
