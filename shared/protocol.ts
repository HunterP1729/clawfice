/**
 * Clawfice — shared protocol.
 *
 * This file is the single contract between:
 *   - provider adapters (server/adapters/*) that turn raw provider events
 *     (e.g. Claude Code hook payloads) into NormalizedEvent objects,
 *   - the OfficeEngine (shared/engine.ts) that derives agent state,
 *   - the local service (server/*) that broadcasts snapshots over WebSocket,
 *   - the browser app (src/*), including the fully client-side demo mode.
 *
 * It must stay free of Node.js and DOM APIs so it can run everywhere.
 */

export const PROTOCOL_VERSION = 1;

/** Providers. 'opencode' and 'gemini-cli' are reserved for future adapters. */
export type ProviderId = 'claude-code' | 'hermes' | 'codex' | 'openclaw' | 'opencode' | 'gemini-cli' | 'demo';
export const PROVIDER_IDS: readonly ProviderId[] = ['claude-code', 'hermes', 'codex', 'openclaw', 'opencode', 'gemini-cli', 'demo'];

/**
 * Visual/semantic state of an agent.
 *  - available:    idle / relaxing / wandering (no active turn)
 *  - working:      actively running a turn (prompt submitted, tools running)
 *  - waiting:      blocked on the user (permission prompt, question, elicitation)
 *  - done:         just finished a turn / subagent finished (short celebration)
 *  - error:        a REAL failure event was received (e.g. StopFailure / API error)
 *  - disconnected: the session ended (SessionEnd) or the subagent left
 *  - unknown:      not enough information (e.g. no events for a long time while "working")
 */
export type AgentState = 'available' | 'working' | 'waiting' | 'done' | 'error' | 'disconnected' | 'unknown';

export const AGENT_STATES: readonly AgentState[] = [
  'available',
  'working',
  'waiting',
  'done',
  'error',
  'disconnected',
  'unknown',
] as const;

export type NormalizedEventKind =
  | 'session.start'
  | 'session.end'
  | 'prompt.submit'
  | 'tool.start'
  | 'tool.end'
  | 'tool.error'
  | 'permission.request'
  | 'permission.denied'
  | 'notification'
  | 'turn.stop'
  | 'turn.error'
  | 'subagent.start'
  | 'subagent.stop'
  | 'compact'
  | 'task.created'
  | 'task.completed';

/**
 * Provider-agnostic event. Adapters MUST only put privacy-safe data here:
 * no prompts, no file contents, no command lines, no tool arguments
 * (except an explicit, short, user-visible `detail` such as a subagent task title).
 */
export interface NormalizedEvent {
  provider: ProviderId;
  kind: NormalizedEventKind;
  /** Epoch milliseconds when the event happened (hook time), not when it was received. */
  ts: number;
  /** Provider session id (Claude Code: session_id). */
  sessionId: string;
  /** Present when the event happened inside a subagent / teammate (Claude Code: agent_id). */
  agentId?: string;
  /** Subagent type (Claude Code: agent_type, e.g. "Explore", "general-purpose"). */
  agentType?: string;
  /** Absolute working directory of the session. Kept local; UI shows only the basename by default. */
  projectPath?: string;
  /** Display name of the project (basename of projectPath). */
  projectName?: string;
  toolName?: string;
  toolUseId?: string;
  /** Short, privacy-safe, human readable detail (e.g. subagent task description). Max 120 chars. */
  detail?: string;
  /**
   * tool.end: opaque keys of the files it changed (keyed hashes, never paths). Equal keys mean
   * the same file. With a single file, `detail` holds its name when the user shares names.
   */
  fileKeys?: string[];
  /**
   * tool.end / tool.error: opaque key of the git working tree the files or the check belong to.
   * Copies of one file in two worktrees share a file key and differ in this one.
   */
  treeKey?: string;
  /**
   * tool.end / tool.error: opaque key of the call (keyed hash of the tool and its input, never
   * the input). Equal keys mean the same call was made again.
   */
  callKey?: string;
  /** tool.end that changed files: 'docs' when every changed file is documentation. */
  edited?: 'code' | 'docs';
  /** tool.end / tool.error of a command that checks the work (tests, build...). */
  check?: { kind: CheckKind; result: CheckResult };
  /** tool.end of an agent-to-agent message: recipient id, launch name or "main". */
  messageTo?: string;
  /** Short summary the sender gave its message (opt-in). */
  messageText?: string;
  /** tool.end of a subagent launch: id and name, so messages sent by name can be resolved. */
  launched?: { agentId: string; name: string };
  /** Ideas the agent explicitly marked for the board (opt-in). */
  ideas?: string[];
  /** turn.stop / subagent.stop / handback: the final message says that tests pass. */
  claimsTested?: boolean;
  /** For tool.start of a subagent-launching tool (Claude Code "Agent"/"Task"): requested subagent type. */
  subagentType?: string;
  /** notification: provider notification type (Claude Code: notification_type). */
  notificationType?: string;
  /** session.start source (startup/resume/clear/compact) or session.end reason. */
  reason?: string;
  /** tool.error / turn.error: short error category, never a raw message with user data. */
  errorKind?: string;
  /** tool.error: interrupted by the user (not a real failure). */
  isInterrupt?: boolean;
  /** Optional session title if the provider exposes one. */
  sessionTitle?: string;
  /** Model name if the provider exposes it (display only). */
  model?: string;
  /** Optional display name override (demo mode / future adapters). Real Claude Code events leave it empty. */
  agentName?: string;
  /** Optional role override (demo mode / future adapters). */
  agentRole?: string;
  /** True for events produced by demo mode or the simulator. Never set by real adapters. */
  simulated?: boolean;
}

export type CheckKind = 'test' | 'typecheck' | 'lint' | 'build';
/** 'unclear': it ran, but the outcome could not be trusted (background, masked exit code...). */
export type CheckResult = 'passed' | 'failed' | 'unclear';

/**
 *  - no-changes: no file changes were seen
 *  - docs-only:  only documentation changed, tests not expected
 *  - verified:   tests passed after the last code change
 *  - failed:     tests failed after the last code change
 *  - unclear:    tests ran after the last code change, outcome unknown
 *  - stale:      tests ran, but code changed afterwards
 *  - untested:   code changed and no test run was seen
 */
export type ReceiptStatus = 'no-changes' | 'docs-only' | 'verified' | 'failed' | 'unclear' | 'stale' | 'untested';
export const RECEIPT_STATUSES: readonly ReceiptStatus[] = ['no-changes', 'docs-only', 'verified', 'failed', 'unclear', 'stale', 'untested'];

/** Proof of done: what backs up an agent's finished work. */
export interface Receipt {
  status: ReceiptStatus;
  /** Epoch ms when the agent finished. */
  ts: number;
  /** Number of files changed, when known. */
  files?: number;
  /** Latest run of each kind of check. `stale`: code changed after it. */
  checks: { kind: CheckKind; result: CheckResult; ts: number; stale: boolean }[];
  /** The agent's final message said that tests pass. */
  claimed?: boolean;
}

/** Work a subagent handed to its lead, and what backs it up (see shared/handoff.ts). */
export interface Handoff {
  ts: number;
  fromKey: string;
  fromName: string;
  color: string;
  receipt: Receipt;
}

/** Finished work waiting for a human to look at it. Kept after the agent leaves. */
export interface ReviewItem {
  id: string;
  /** Epoch ms when the work was finished. */
  ts: number;
  agentKey: string;
  agentName: string;
  color: string;
  provider: ProviderId;
  sessionId: string;
  projectName?: string;
  receipt: Receipt;
  /** Files that other agents changed too. */
  clashes: { id: string; fileName?: string; merge?: boolean; others: string[] }[];
  /** Subagent handoffs that nothing backed up when the work was finished. */
  unbacked: number;
  simulated?: boolean;
}

/**
 * One agent speaking to another: a subagent is briefed, a message is sent, a result is reported.
 * Always backed by a real provider event.
 */
export interface Talk {
  id: string;
  ts: number;
  kind: 'brief' | 'message' | 'report';
  fromKey: string;
  toKey: string;
  text?: string;
  /** report: what backs up the work being handed over. */
  receipt?: Receipt;
}

/** An idea an agent put on the board. Kept after the agent leaves. */
export interface Idea {
  id: string;
  ts: number;
  agentKey: string;
  agentName: string;
  color: string;
  text: string;
  projectName?: string;
  simulated?: boolean;
}

export type StuckReason = 'failing' | 'checks' | 'repeating' | 'silent';
export const STUCK_REASONS: readonly StuckReason[] = ['failing', 'checks', 'repeating', 'silent'];

/** Signs that an agent is going round in circles. A hint to look, not an error. */
export interface Stuck {
  reason: StuckReason;
  /** Epoch ms when it was noticed; for 'silent', of the last sign of life. */
  since: number;
  /** Failures or identical calls so far. */
  count?: number;
  tool?: string;
  check?: CheckKind;
}

/** Two or more agents changed the same file recently. */
export interface Collision {
  id: string;
  /** Agents involved, in the order they first changed the file. */
  agentKeys: string[];
  /** Their names, in the same order: with `merge`, some may have left the office already. */
  agentNames?: string[];
  /** The changes are in separate git worktrees: nothing is overwritten now, but merging may conflict. */
  merge?: boolean;
  /** Epoch ms when the file became contested. */
  since: number;
  /** Epoch ms of the latest change by one of these agents. */
  lastAt: number;
  /** Base name, only when the user opted in to `shareFileNames`. */
  fileName?: string;
  projectName?: string;
}

export type ActivityLevel = 'info' | 'success' | 'warning' | 'error';

export interface ActivityEntry {
  id: string;
  ts: number;
  agentKey: string;
  agentName: string;
  sessionId: string;
  projectName?: string;
  /** 'collision', 'talk', 'idea', 'stuck' and 'handoff' are derived by the engine, never sent by a provider. */
  kind: NormalizedEventKind | 'collision' | 'talk' | 'idea' | 'stuck' | 'handoff';
  level: ActivityLevel;
  /** Stable i18n-friendly message key, e.g. "activity.toolStart". */
  messageKey: string;
  /** Interpolation params for messageKey (tool name, detail...). */
  params?: Record<string, string | number>;
  simulated?: boolean;
}

export type AgentKind = 'main' | 'subagent';

export interface AgentSnapshot {
  /** Unique key: `${provider}:${sessionId}` for main agents, `${provider}:${sessionId}:${agentId}` for subagents. */
  key: string;
  provider: ProviderId;
  kind: AgentKind;
  sessionId: string;
  agentId?: string;
  /** Key of the parent (main) agent for subagents. */
  parentKey?: string;
  /** Short unique identifier shown in the UI (e.g. "cc-29cd8c38" or "sa-a5a95e46"). */
  shortId: string;
  name: string;
  /** Role / function, when available (e.g. subagent type). */
  role?: string;
  /** Hex color "#rrggbb", deterministic per key. */
  color: string;
  /** Desk index in the office (0..DESK_COUNT-1) or -1 when no desk is free (lounge). */
  deskIndex: number;
  state: AgentState;
  /** Epoch ms of the last state change. */
  stateSince: number;
  /** Machine-readable reason for the current state (e.g. "tool.start", "inactivity"). */
  stateReason?: string;
  currentTool?: string;
  currentTask?: string;
  projectName?: string;
  projectPath?: string;
  model?: string;
  createdAt: number;
  lastEventAt: number;
  toolCount: number;
  errorCount: number;
  /** Epoch ms until which the UI should show a transient red "tool failed" badge. */
  toolErrorUntil?: number;
  lastError?: { ts: number; tool?: string; kind?: string };
  /** Present while the agent looks stuck. */
  stuck?: Stuck;
  /** Present from the end of a turn until the agent works again. */
  receipt?: Receipt;
  /** Main agents: latest work handed over by subagents, newest first. */
  handoffs?: Handoff[];
  /** Most recent activity for this agent (newest first, capped). */
  recent: ActivityEntry[];
  simulated: boolean;
}

export interface OfficeSnapshot {
  agents: AgentSnapshot[];
  activity: ActivityEntry[];
  /** Absent when talking to a service without the collision radar. */
  collisions?: Collision[];
  /** Newest first. */
  ideas?: Idea[];
  /** Newest first. */
  reviews?: ReviewItem[];
  serverTime: number;
}

/* ---------------------------- WebSocket protocol --------------------------- */

export type ServerMessage =
  | {
      type: 'hello';
      protocol: number;
      serverVersion: string;
      /** Providers with an active adapter on this server. */
      providers: ProviderId[];
      snapshot: OfficeSnapshot;
    }
  | { type: 'agent.upsert'; agent: AgentSnapshot }
  | { type: 'agent.remove'; key: string }
  | { type: 'activity'; entry: ActivityEntry }
  /** Full list of current collisions, sent whenever it changes. */
  | { type: 'collisions'; collisions: Collision[] }
  /** Full review list, sent whenever it changes. */
  | { type: 'reviews'; reviews: ReviewItem[] }
  | { type: 'talk'; talk: Talk }
  | { type: 'idea'; idea: Idea }
  | { type: 'pong'; serverTime: number };

/** The UI can only ping. The server never executes anything requested by clients. */
export type ClientMessage = { type: 'ping' };

/* --------------------------------- Office ---------------------------------- */

/** Number of desks in the office layout. The 3D scene must provide exactly this many desks. */
export const DESK_COUNT = 10;

/** Default local service port and host. The service listens on loopback only by default. */
export const DEFAULT_PORT = 4317;
export const DEFAULT_HOST = '127.0.0.1';

/** Header carrying the local ingest token (see ~/.agent-office-3d/config.json). */
export const TOKEN_HEADER = 'x-agent-office-token';

/** Character palette (pastel, readable on dark backgrounds). */
export const AGENT_COLORS = [
  '#77DD77', // brand green
  '#7FB8FF',
  '#FFB36B',
  '#E58CFF',
  '#FF8A8A',
  '#6EE7D8',
  '#FFE07A',
  '#B39DFF',
  '#9BE36D',
  '#FF9EC7',
] as const;
