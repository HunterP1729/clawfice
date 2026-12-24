# Roadmap

Ideas for the next versions of Clawfice. **Nothing here has a date or a promise** —
it is the list we work from, and it changes as people use the project. The same list hangs on
the **“Próximas versões / Next versions”** board inside the office (left wall, next to the door).

Want something? Open an [issue](https://github.com/HunterP1729/clawfice/issues) — ideas that
come from the community are credited here with the author's handle.

## Shipped

- **v0.3** — first release as Clawfice: Hermes, Codex and OpenClaw, proof of done, collision radar,
  stuck detector, review desk, handoff check, the "While you were away" replay and a new look.
- **v0.2** — first-person mode (walk the office, collide with walls and desks), “see as the agent”
  (the agent's monitor shows its live task, tool and log), and talking to an agent (opt-in, through
  a read-only copy of its Claude Code session). Office code split so maps and agent adapters can
  be added later.
- **v0.1** — Claude Code adapter with subagents, isometric 3D office, demo mode, EN / PT-BR.

## Next

### More agents

- [x] **Hermes, OpenAI Codex, OpenClaw** — sessions show up in the office (event adapters). Chatting
  with them is still open.
- [ ] **Google Antigravity** — same, for Antigravity agents.
- [ ] **Other agents** — OpenCode, Gemini CLI… The seams already exist:
  `server/adapters/` (events) and `server/chat/` (`AgentChatAdapter`, chat). The Codex and
  Antigravity chat adapters are registered as *not implemented* stubs.

### More maps

- [ ] **Futuristic office**, **house**, **spaceship**. Maps are registered in
  `src/office/maps/` (`MapDefinition`); today only `office` is playable, the others are
  `planned` entries.

### Organizing many agents

- [ ] **Floors per folder, rooms per project** — suggested by
  [@vellosuite](https://github.com/vellosuite) in
  [#9](https://github.com/vitormenoli/agent-office-3d/issues/9). Idea: group agents on floors by
  folder through `companies` in `config.json`, and into rooms by project through a config mapping
  (or a hook field). To be built in small PRs, each passing `npm run check`.

### Later

- [ ] Character customization and custom office layouts
- [x] Session replay (the last 24 hours, in memory)
- [ ] Saving a replay as a file
- [ ] Optional desktop notification when an agent is waiting for you

## Thanks

- [@vellosuite](https://github.com/vellosuite) — Content-Security-Policy fix for the demo site
  ([#8](https://github.com/vitormenoli/agent-office-3d/pull/8)) and the floors/rooms idea
  ([#9](https://github.com/vitormenoli/agent-office-3d/issues/9)).
