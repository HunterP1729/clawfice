# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **The Mole** (off by default, demo mode only for now). Switch it on in the settings and some of the
  changes you read in the review tab have one bug planted in them: a missing check, a condition
  turned around, an “and” that became an “or”. Approve it and the lights go out, and an agent takes
  a bow under a spotlight. Pick the right line and it puts its hands up. Either way you see at once
  what the agent really wrote, and the review tab keeps count of what you catch and what you miss.
  The bug is planted by simple rules, without AI, and only in the copy on the screen. Your results
  stay in your browser. The code you read is made up.
- The website shows the Mole on its tour, with a button that opens the demo at the switch.

### Fixed

- Going from the website into the office no longer logs an error from the 3D tour.

## [0.3.0] — 2026-12-24

First release as Clawfice.

### Changed

- **New website.** It opens on the office as a model on a stone table in a desert palace, and
  scrolling moves the camera into the room and from one feature to the next. Phones and computers
  without 3D see pictures of the same places.
- **New decor.** Raw concrete walls with ribs and deep window fins, polished concrete floors, slab
  furniture, and a palette of sand, smoked timber, rust and slate blue. The room is taller, and the
  sun now enters through light wells in the roof: it falls as shafts, moves with the time of day and
  washes over the sign. Low quality paints the pools of light on the floor instead.
- A **ticker** along the back wall shows who is in the office and what state they are in.
- Puzzles around the office: a knight's tour, a Truchet maze, Pythagoras and a Soma cube.
- **The project is now called Clawfice**, a fork of Agent Office 3D, with its own logo: a concrete
  block with a round chamber, a sun inside, and a slanted light shaft that makes the claw. It
  has its own data folder (`~/.clawfice`), port (4327), hook marker and `CLAWFICE_*` variables, so it
  can run next to Agent Office 3D. Coming from there, run `npm run setup` once.
- The office has walls on all four sides. Seen from above, the ones in front are cut low so they
  hide nobody; the roof is only there in first person and in the agent's view.
- **Much smoother 3D**: desk monitors no longer stall the graphics chip, characters are drawn with a
  third of the objects, shadows refresh only when needed, and the render resolution adapts to what
  the machine can keep up with. `?perf=1` in the address shows frame rate and graphics chip.
- A notice explains how to turn on graphics acceleration when the browser draws 3D on the processor,
  and the office switches to a light version meanwhile.

### Removed

- The Brazilian Portuguese version. Clawfice is in English only.

### Added

- `npm run test:agents` runs the real Claude Code, Hermes, Codex and OpenClaw against a scripted model,
  without an account or cost. A workflow repeats it every week with the newest versions.
- `npm start` builds again after an update and refreshes the copied hooks.
- A test counts from when it started, so a late report can't make later changes look tested.
- An agent that asks for approval stays *waiting* when the start of that call is reported late.
- **Hermes, Codex and OpenClaw** join the office, with the same proof of done, collisions and stuck
  detection as Claude Code. See `docs/other-agents.md`.
- **Collision radar across git worktrees**: agents that change the same file in separate worktrees
  are flagged as a merge risk, also a lead and its own subagent. Tests now only prove work in the
  worktree they ran in.
- **Handoff check**: when a subagent reports back, the lead shows whether tests back the work up. The
  hook reads locally whether the final message says that tests pass and sends only yes or no.
- **Review desk**: finished work lands in a tray and a sidebar tab, riskiest first.
- **While you were away**: a 30-second replay of what you missed that stops at failures, clashes and
  unproven work. The service keeps the last 24 hours of events in memory only.
- **Stuck detector**: flags an agent that makes the same call 5 times without a new edit, fails the
  same check 4 times, has 4 tool failures in a row, or goes quiet for 10 minutes mid-task. The hook
  identifies calls by a keyed hash, never the command; `"stuckDetector": false` sends none.
- **Lighting** setting: Auto (follows your clock), Day, Sunset and Night, with lamp glow, window
  beams, drifting dust and contact shadows. First person now has a ceiling and four walls.

- **Proof of done**: a finished agent gets a green tick only when tests passed after its last code
  change. A folder on its desk, the sidebar and the detail panel show the verdict and its evidence.
  `testCommands` adds your own test commands.
- **Walking orchestrator**: briefings, messages and reports between a session and its subagents are
  acted out at the subagent's desk, with a speech bubble.
- **Idea hologram** and *Ideas* tab for lines agents mark with `IDEA:` (opt-in, `shareIdeas`).
- **Break area**: agents without work gather in the front-left corner, with couches,
  ping-pong, arcades and a hamster wheel. They use the rest of the office only when it is full.
- **Collision radar**: a red link between agents that changed the same file in the last 15 minutes,
  a sidebar alert and an activity entry. The hook identifies files by a keyed hash, never a path;
  `"collisionRadar": false` turns it off.

## [0.2.0] — 2026-12-15

### Added

- **First-person mode** (**F** or *Enter the office*): you walk the office as a character labeled
  **YOU** — WASD, mouse look (pointer lock), Shift to run, arrow keys to turn, Esc to leave.
  Eye-height camera, collision with walls, desks, furniture and other characters (nav grid).
- **See as the agent** (**V** near an agent): the camera moves into the agent's eyes and its
  monitor(s) show its live state — task, tool, file name (only with `shareFileNames`), activity
  log. Never commands or file contents.
- **Talk to an agent** (**E** near an agent, or *Talk* in the detail panel) — **opt-in**
  (`"chat": true` in `config.json`, off by default, never with `--allow-remote`). A read-only,
  throwaway fork of the agent's Claude Code session answers (`claude -p --resume --fork-session
  --no-session-persistence --tools Read,Grep,Glob`), streamed into a balloon over the agent and a
  chat panel; the agent turns to face you. Same-origin token, rate and concurrency limits,
  timeout. Demo mode answers with scripted, clearly marked text. See `docs/agent-chat.md`.
- Smooth 0.5 s camera transitions between the overview, first person and the agent's eyes.
- **"Next versions" board** in the office (Codex, Antigravity, other agents, more maps,
  floors/rooms by project) and `ROADMAP.md` with community credits.
- Code seams for later: `src/office/maps/` (`MapDefinition`, only `office` playable) and
  `server/chat/` (`AgentChatAdapter`; Codex and Antigravity registered as not implemented).

### Changed

- **F** now enters/leaves first person; full screen moved to **Shift + F**.
- One wall poster made room for the roadmap board.

### Dependencies

- Merged Dependabot updates (lint and build tooling, jsdom, ws, fonts, GitHub Actions) and the CSP fix by
  [@vellosuite](https://github.com/vellosuite) (#8).

## [0.1.0] — 2026-12-05

First public release.

### Added

- **3D office**: isometric, fully procedural office with 10 desks and a lounge, built with
  React Three Fiber; one stylized character per agent and per subagent, with deterministic colors.
- **Agent states**: available, working, waiting, done, error, disconnected and unknown, derived by
  the shared `OfficeEngine` state machine. Errors only come from real failure events; inactivity
  becomes `unknown`.
- **Claude Code integration** through official async command hooks (14 events, including
  `SubagentStart` / `SubagentStop`), with a zero-dependency, privacy-preserving hook script.
- **Local service** (`node:http` + `ws`) on `127.0.0.1:4317`: token-protected ingest
  (`POST /api/events/:provider`), Host/Origin checks, rate and size limits, WebSocket stream at
  `/ws`, `GET /api/health` and `GET /api/state`.
- **Provider adapter interface** with the Claude Code adapter; Codex, OpenCode, Gemini CLI and
  OpenClaw registered as planned stubs.
- **Guided setup** (`npm run setup`): Node check, build, local config with a random token, Claude
  Code detection and hook installation for all projects, one project or skip — with backups.
- **Hook management**: `hooks:install`, `hooks:uninstall`, `hooks:status` with `--scope`,
  `--project`, `--yes` and `--dry-run`; `npm run uninstall` with optional `--purge-data`.
- **Demo mode**: in-browser simulator using the same engine, always labeled
  "DEMO MODE — SIMULATED DATA"; `npm run simulate` for simulated traffic to a running service.
- **Office UI**: sidebar with agents grouped by project/session, filters, agent detail panel with
  recent activity, follow camera, camera controls, settings (quality, animations, labels, language),
  offline overlay with automatic reconnect.
- **Landing page** with an interactive demo preview, install tutorial and Claude Code integration
  guide; GitHub Pages build (`npm run build:pages`, demo only).
- **Internationalization**: English and Brazilian Portuguese.
- **Documentation**: installation, troubleshooting, architecture, privacy, uninstall, Claude Code
  integration, adapters, release checklist.
- **CI** (Ubuntu Node 22/24, Windows Node 22) and GitHub Pages deployment workflows, issue and PR
  templates, Dependabot.

[Unreleased]: https://github.com/HunterP1729/clawfice/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/HunterP1729/clawfice/releases/tag/v0.3.0
[0.2.0]: https://github.com/vitormenoli/agent-office-3d/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/vitormenoli/agent-office-3d/releases/tag/v0.1.0
