/**
 * Claude Code adapter: IngestEnvelope (POSTed by integrations/claude-code/hook.mjs)
 * -> NormalizedEvent[].
 *
 * The hook already whitelists fields, but this module re-validates everything
 * (defense in depth): even if a raw, unsanitized Claude Code payload is posted
 * here, only the whitelisted, validated fields below can reach the engine.
 * Prompts, tool inputs/outputs, messages, transcript paths and error texts are
 * never read.
 */
import { basename } from '../../../shared/engine.ts';
import type { CheckKind, CheckResult, NormalizedEvent, NormalizedEventKind, ProviderId } from '../../../shared/protocol.ts';

/** Accepted clock skew between the hook timestamp and the time of receipt. */
export const MAX_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

export const CLAUDE_EVENT_MAP: Readonly<Record<string, NormalizedEventKind>> = Object.freeze({
  SessionStart: 'session.start',
  SessionEnd: 'session.end',
  UserPromptSubmit: 'prompt.submit',
  PreToolUse: 'tool.start',
  PostToolUse: 'tool.end',
  PostToolUseFailure: 'tool.error',
  PermissionRequest: 'permission.request',
  PermissionDenied: 'permission.denied',
  Notification: 'notification',
  Stop: 'turn.stop',
  StopFailure: 'turn.error',
  SubagentStart: 'subagent.start',
  SubagentStop: 'subagent.stop',
  PreCompact: 'compact',
  TaskCreated: 'task.created',
  TaskCompleted: 'task.completed',
});

const SUBAGENT_TOOLS = new Set(['Agent', 'Task']);
const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);
/** Tools that can change files. */
const WRITE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit', ...SHELL_TOOLS]);
const MESSAGE_TOOLS = new Set(['SendMessage', 'SubagentHandback']);
const CHECK_KINDS: readonly CheckKind[] = ['test', 'typecheck', 'lint', 'build'];
const CHECK_RESULTS: readonly CheckResult[] = ['passed', 'failed', 'unclear'];
const MAX_FILE_KEYS = 50;
const MAX_IDEAS = 5;

const RE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const RE_TOOL = /^[A-Za-z0-9_.:-]{1,128}$/;
const RE_FILE_KEY = /^[a-f0-9]{32}$/;
const RE_CATEGORY = /^[a-z_]{1,40}$/;
const RE_NOTIFICATION = /^[a-z_]{1,64}$/;
// eslint-disable-next-line no-control-regex
const RE_UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u202A-\u202E\u2066-\u2069]/g;

type Obj = Record<string, unknown>;

function isPlainObject(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Strip control/bidi characters, collapse whitespace, truncate to `max` code points. */
export function cleanString(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.slice(0, max * 4).replace(RE_UNSAFE_CHARS, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return undefined;
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : s;
}

function matching(v: unknown, re: RegExp): string | undefined {
  return typeof v === 'string' && re.test(v) ? v : undefined;
}

/** Validates the envelope and returns the timestamp to use, or null when invalid. */
function validateEnvelope(body: unknown, receivedAt: number): { ts: number; payload: Obj; simulated: boolean } | null {
  if (!isPlainObject(body)) return null;
  if (body.v !== 1) return null;
  if (body.source !== 'hook' && body.source !== 'simulator') return null;
  if (!isPlainObject(body.payload)) return null;
  const now = Number.isFinite(receivedAt) ? receivedAt : Date.now();
  const raw = body.ts;
  const ts = typeof raw === 'number' && Number.isFinite(raw) && Math.abs(raw - now) <= MAX_CLOCK_SKEW_MS ? raw : now;
  return { ts, payload: body.payload, simulated: body.source === 'simulator' };
}

/** Fields that only make sense once a tool call completed: changed files, launches, messages. */
function readCompletedTool(ev: NormalizedEvent, toolName: string, d: Obj): void {
  if (WRITE_TOOLS.has(toolName)) {
    if (d.edited === 'code' || d.edited === 'docs') ev.edited = d.edited;
    if (Array.isArray(d.file_keys)) {
      const keys = d.file_keys.slice(0, MAX_FILE_KEYS).filter((k): k is string => matching(k, RE_FILE_KEY) !== undefined);
      if (keys.length > 0) ev.fileKeys = [...new Set(keys)];
    }
  } else if (SUBAGENT_TOOLS.has(toolName)) {
    const agentId = matching(d.launched_id, RE_ID);
    const name = matching(d.agent_name, RE_ID);
    if (agentId && name) ev.launched = { agentId, name };
  } else if (MESSAGE_TOOLS.has(toolName)) {
    const to = matching(d.to, RE_ID);
    if (!to) return;
    ev.messageTo = to;
    const summary = cleanString(d.summary, 100);
    if (summary) ev.messageText = summary;
  }
}

/**
 * Convert one envelope into zero or one NormalizedEvent.
 * Never throws; returns [] for anything it cannot understand.
 */
export function normalizeClaudeCode(body: unknown, receivedAt: number, provider: ProviderId = 'claude-code'): NormalizedEvent[] {
  try {
    const env = validateEnvelope(body, receivedAt);
    if (!env) return [];
    const p = env.payload;

    const eventName = typeof p.hook_event_name === 'string' ? p.hook_event_name : '';
    const kind = Object.prototype.hasOwnProperty.call(CLAUDE_EVENT_MAP, eventName) ? CLAUDE_EVENT_MAP[eventName] : undefined;
    if (!kind) return [];

    const sessionId = matching(p.session_id, RE_ID);
    if (!sessionId) return [];

    // An event from inside a subagent with an unusable id cannot be attributed safely.
    let agentId: string | undefined;
    if (p.agent_id !== undefined && p.agent_id !== null) {
      agentId = matching(p.agent_id, RE_ID);
      if (!agentId) return [];
    }

    const ev: NormalizedEvent = { provider, kind, ts: env.ts, sessionId };
    if (agentId) ev.agentId = agentId;

    const agentType = cleanString(p.agent_type, 64);
    if (agentType && agentId) ev.agentType = agentType;

    const cwd = cleanString(p.cwd, 1024);
    if (cwd) {
      ev.projectPath = cwd;
      const name = cleanString(basename(cwd), 80);
      if (name) ev.projectName = name;
    }

    const toolName = matching(p.tool_name, RE_TOOL);
    if (toolName) ev.toolName = toolName;
    const toolUseId = matching(p.tool_use_id, RE_ID);
    if (toolUseId) ev.toolUseId = toolUseId;

    if (kind === 'session.start') {
      const source = matching(p.source, RE_CATEGORY);
      if (source) ev.reason = source;
    } else {
      const reason = matching(p.reason, RE_CATEGORY);
      if (reason) ev.reason = reason;
    }

    if (kind === 'notification') {
      const nt = matching(p.notification_type, RE_NOTIFICATION);
      if (nt) ev.notificationType = nt;
    }

    if (kind === 'tool.error' || kind === 'turn.error') {
      const errorKind = matching(p.error_kind, RE_CATEGORY);
      if (errorKind) ev.errorKind = errorKind;
    }
    if (kind === 'tool.error' && typeof p.is_interrupt === 'boolean') ev.isInterrupt = p.is_interrupt;

    const model = cleanString(p.model, 100);
    if (model) ev.model = model;
    const title = cleanString(p.session_title, 80);
    if (title) ev.sessionTitle = title;

    if (isPlainObject(p.tool_detail)) {
      const d = p.tool_detail;
      if (toolName && SUBAGENT_TOOLS.has(toolName)) {
        const description = cleanString(d.description, 100);
        if (description) ev.detail = description;
        const subagentType = cleanString(d.subagent_type, 64);
        if (subagentType) ev.subagentType = subagentType;
      }
      if (!ev.detail && typeof d.file === 'string') {
        const file = cleanString(basename(d.file), 120);
        if (file) ev.detail = file;
      }
      if (kind === 'tool.end' && toolName) readCompletedTool(ev, toolName, d);
      if ((kind === 'tool.end' || kind === 'tool.error') && toolName && SHELL_TOOLS.has(toolName) && isPlainObject(d.check)) {
        const raw = d.check;
        const checkKind = CHECK_KINDS.find((k) => k === raw.kind);
        const result = CHECK_RESULTS.find((r) => r === raw.result);
        if (checkKind && result) ev.check = { kind: checkKind, result };
      }
      if (kind === 'tool.end' || kind === 'tool.error') {
        const callKey = matching(d.call_key, RE_FILE_KEY);
        if (callKey) ev.callKey = callKey;
        const treeKey = matching(d.tree_key, RE_FILE_KEY);
        if (treeKey && (ev.edited || ev.check)) ev.treeKey = treeKey;
      }
    }

    if (p.claims_tested === true && (kind === 'turn.stop' || kind === 'subagent.stop' || ev.messageTo)) ev.claimsTested = true;

    if (Array.isArray(p.ideas)) {
      const ideas = p.ideas.slice(0, MAX_IDEAS).flatMap((i) => cleanString(i, 140) ?? []);
      if (ideas.length > 0) ev.ideas = ideas;
    }

    if (env.simulated) ev.simulated = true;
    return [ev];
  } catch {
    return [];
  }
}
