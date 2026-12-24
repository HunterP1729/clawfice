/**
 * Defensive validation of messages received from the local service.
 * The WebSocket is local, but the UI must never crash (or render garbage)
 * because of an unexpected or malformed message: unknown types are ignored,
 * invalid agents/entries are dropped and optional fields are normalised.
 */
import {
  AGENT_STATES,
  PROVIDER_IDS as PROVIDERS,
  RECEIPT_STATUSES,
  type ActivityEntry,
  type ActivityLevel,
  type AgentSnapshot,
  type Collision,
  type Handoff,
  type Idea,
  type OfficeSnapshot,
  type ProviderId,
  type Receipt,
  type ReviewItem,
  type ServerMessage,
  type Stuck,
  STUCK_REASONS,
  type Talk,
} from '../../shared/protocol.ts';

type Obj = Record<string, unknown>;

const LEVELS: readonly ActivityLevel[] = ['info', 'success', 'warning', 'error'];
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

export function sanitizeActivity(raw: unknown): ActivityEntry | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  const ts = num(raw.ts);
  const agentKey = str(raw.agentKey);
  const messageKey = str(raw.messageKey);
  const kind = str(raw.kind);
  if (!id || ts === undefined || !agentKey || !messageKey || !kind) return null;
  const level = LEVELS.includes(raw.level as ActivityLevel) ? (raw.level as ActivityLevel) : 'info';
  let params: Record<string, string | number> | undefined;
  if (isObj(raw.params)) {
    params = {};
    for (const [k, v] of Object.entries(raw.params)) {
      if (typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))) params[k] = v;
    }
  }
  return {
    id,
    ts,
    agentKey,
    agentName: str(raw.agentName) ?? '?',
    sessionId: str(raw.sessionId) ?? '',
    projectName: str(raw.projectName),
    kind: kind as ActivityEntry['kind'],
    level,
    messageKey,
    params,
    simulated: raw.simulated === true ? true : undefined,
  };
}

const CHECK_KINDS: readonly unknown[] = ['test', 'typecheck', 'lint', 'build'];
const CHECK_RESULTS: readonly unknown[] = ['passed', 'failed', 'unclear'];

function sanitizeReceipt(raw: unknown): Receipt | undefined {
  if (!isObj(raw) || !RECEIPT_STATUSES.includes(raw.status as Receipt['status'])) return undefined;
  const checks = (Array.isArray(raw.checks) ? raw.checks : []).filter(
    (c): c is Receipt['checks'][number] => isObj(c) && CHECK_KINDS.includes(c.kind) && CHECK_RESULTS.includes(c.result) && num(c.ts) !== undefined,
  );
  return {
    status: raw.status as Receipt['status'],
    ts: num(raw.ts) ?? 0,
    files: num(raw.files),
    checks: checks.map((c) => ({ kind: c.kind, result: c.result, ts: c.ts, stale: c.stale === true })),
    ...(raw.claimed === true ? { claimed: true } : {}),
  };
}

const colorOf = (v: unknown) => (HEX_COLOR.test(str(v) ?? '') ? (v as string) : '#77DD77');

function sanitizeHandoff(raw: unknown): Handoff | null {
  if (!isObj(raw)) return null;
  const fromKey = str(raw.fromKey);
  const receipt = sanitizeReceipt(raw.receipt);
  if (!fromKey || !receipt) return null;
  return { ts: num(raw.ts) ?? 0, fromKey, fromName: str(raw.fromName) ?? '?', color: colorOf(raw.color), receipt };
}

export function sanitizeReviews(raw: unknown): ReviewItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r: unknown) => {
    if (!isObj(r)) return [];
    const id = str(r.id);
    const agentKey = str(r.agentKey);
    const receipt = sanitizeReceipt(r.receipt);
    if (!id || !agentKey || !receipt) return [];
    const clashes = (Array.isArray(r.clashes) ? r.clashes : []).flatMap((c: unknown) => {
      if (!isObj(c) || !str(c.id)) return [];
      const others = Array.isArray(c.others) ? c.others.filter((o): o is string => typeof o === 'string') : [];
      return [{ id: c.id as string, fileName: str(c.fileName), merge: c.merge === true ? true : undefined, others }];
    });
    return [
      {
        id,
        ts: num(r.ts) ?? 0,
        agentKey,
        agentName: str(r.agentName) ?? '?',
        color: colorOf(r.color),
        provider: PROVIDERS.includes(r.provider as ProviderId) ? (r.provider as ProviderId) : 'claude-code',
        sessionId: str(r.sessionId) ?? '',
        projectName: str(r.projectName),
        receipt,
        clashes,
        unbacked: num(r.unbacked) ?? 0,
        simulated: r.simulated === true ? true : undefined,
      },
    ];
  });
}

function sanitizeStuck(raw: unknown): Stuck | undefined {
  if (!isObj(raw) || !STUCK_REASONS.includes(raw.reason as Stuck['reason'])) return undefined;
  return {
    reason: raw.reason as Stuck['reason'],
    since: num(raw.since) ?? 0,
    count: num(raw.count),
    tool: str(raw.tool),
    check: CHECK_KINDS.includes(raw.check) ? (raw.check as Stuck['check']) : undefined,
  };
}

export function sanitizeTalk(raw: unknown): Talk | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  const fromKey = str(raw.fromKey);
  const toKey = str(raw.toKey);
  const ts = num(raw.ts);
  if (!id || !fromKey || !toKey || ts === undefined) return null;
  if (raw.kind !== 'brief' && raw.kind !== 'message' && raw.kind !== 'report') return null;
  return { id, ts, kind: raw.kind, fromKey, toKey, text: str(raw.text), receipt: sanitizeReceipt(raw.receipt) };
}

export function sanitizeIdea(raw: unknown): Idea | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  const text = str(raw.text);
  const ts = num(raw.ts);
  if (!id || !text || ts === undefined) return null;
  return {
    id,
    ts,
    text,
    agentKey: str(raw.agentKey) ?? '',
    agentName: str(raw.agentName) ?? '?',
    color: HEX_COLOR.test(str(raw.color) ?? '') ? (raw.color as string) : '#77DD77',
    projectName: str(raw.projectName),
    simulated: raw.simulated === true ? true : undefined,
  };
}

export function sanitizeAgent(raw: unknown): AgentSnapshot | null {
  if (!isObj(raw)) return null;
  const key = str(raw.key);
  const sessionId = str(raw.sessionId);
  const state = raw.state as AgentSnapshot['state'];
  if (!key || !sessionId || !AGENT_STATES.includes(state)) return null;
  const kind: AgentSnapshot['kind'] = raw.kind === 'subagent' ? 'subagent' : 'main';
  const provider = PROVIDERS.includes(raw.provider as ProviderId) ? (raw.provider as ProviderId) : 'claude-code';
  const recent = Array.isArray(raw.recent)
    ? raw.recent.map(sanitizeActivity).filter((e): e is ActivityEntry => e !== null)
    : [];
  const lastError = isObj(raw.lastError) && num(raw.lastError.ts) !== undefined
    ? { ts: num(raw.lastError.ts) as number, tool: str(raw.lastError.tool), kind: str(raw.lastError.kind) }
    : undefined;
  const createdAt = num(raw.createdAt) ?? 0;
  return {
    key,
    provider,
    kind,
    sessionId,
    agentId: str(raw.agentId),
    parentKey: str(raw.parentKey),
    shortId: str(raw.shortId) ?? key.slice(-8),
    name: str(raw.name) ?? '?',
    role: str(raw.role),
    color: HEX_COLOR.test(str(raw.color) ?? '') ? (raw.color as string) : '#77DD77',
    deskIndex: Number.isInteger(raw.deskIndex) ? (raw.deskIndex as number) : -1,
    state,
    stateSince: num(raw.stateSince) ?? 0,
    stateReason: str(raw.stateReason),
    currentTool: str(raw.currentTool),
    currentTask: str(raw.currentTask),
    projectName: str(raw.projectName),
    projectPath: str(raw.projectPath),
    model: str(raw.model),
    createdAt,
    lastEventAt: num(raw.lastEventAt) ?? createdAt,
    toolCount: num(raw.toolCount) ?? 0,
    errorCount: num(raw.errorCount) ?? 0,
    toolErrorUntil: num(raw.toolErrorUntil),
    lastError,
    stuck: sanitizeStuck(raw.stuck),
    receipt: sanitizeReceipt(raw.receipt),
    handoffs: Array.isArray(raw.handoffs) ? raw.handoffs.flatMap((h) => sanitizeHandoff(h) ?? []) : undefined,
    recent,
    simulated: raw.simulated === true,
  };
}

export function sanitizeCollisions(raw: unknown): Collision[] {
  if (!Array.isArray(raw)) return [];
  const out: Collision[] = [];
  for (const c of raw) {
    if (!isObj(c)) continue;
    const id = str(c.id);
    const agentKeys = Array.isArray(c.agentKeys) ? [...new Set(c.agentKeys.filter((k): k is string => typeof k === 'string'))] : [];
    if (!id || agentKeys.length < 2) continue;
    const since = num(c.since) ?? 0;
    const names = Array.isArray(c.agentNames) ? c.agentNames : [];
    out.push({
      id,
      agentKeys,
      agentNames: names.length === agentKeys.length ? names.map((n) => str(n) ?? '?') : undefined,
      merge: c.merge === true ? true : undefined,
      since,
      lastAt: num(c.lastAt) ?? since,
      fileName: str(c.fileName),
      projectName: str(c.projectName),
    });
  }
  return out;
}

export function sanitizeSnapshot(raw: unknown): OfficeSnapshot | null {
  if (!isObj(raw) || !Array.isArray(raw.agents) || !Array.isArray(raw.activity)) return null;
  return {
    agents: raw.agents.map(sanitizeAgent).filter((a): a is AgentSnapshot => a !== null),
    activity: raw.activity.map(sanitizeActivity).filter((e): e is ActivityEntry => e !== null),
    collisions: sanitizeCollisions(raw.collisions),
    ideas: Array.isArray(raw.ideas) ? raw.ideas.flatMap((i) => sanitizeIdea(i) ?? []) : [],
    reviews: sanitizeReviews(raw.reviews),
    serverTime: num(raw.serverTime) ?? Date.now(),
  };
}

/** Parse a raw WebSocket payload. Returns null for anything that is not a known, well-formed message. */
export function parseServerMessage(data: unknown): ServerMessage | null {
  let raw: unknown = data;
  if (typeof data === 'string') {
    try {
      raw = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!isObj(raw)) return null;
  switch (raw.type) {
    case 'hello': {
      const snapshot = sanitizeSnapshot(raw.snapshot);
      if (!snapshot) return null;
      const providers = Array.isArray(raw.providers)
        ? raw.providers.filter((p): p is ProviderId => PROVIDERS.includes(p as ProviderId))
        : [];
      return {
        type: 'hello',
        protocol: num(raw.protocol) ?? 0,
        serverVersion: str(raw.serverVersion) ?? '',
        providers,
        snapshot,
      };
    }
    case 'agent.upsert': {
      const agent = sanitizeAgent(raw.agent);
      return agent ? { type: 'agent.upsert', agent } : null;
    }
    case 'agent.remove': {
      const key = str(raw.key);
      return key ? { type: 'agent.remove', key } : null;
    }
    case 'activity': {
      const entry = sanitizeActivity(raw.entry);
      return entry ? { type: 'activity', entry } : null;
    }
    case 'collisions':
      return { type: 'collisions', collisions: sanitizeCollisions(raw.collisions) };
    case 'reviews':
      return { type: 'reviews', reviews: sanitizeReviews(raw.reviews) };
    case 'talk': {
      const talk = sanitizeTalk(raw.talk);
      return talk ? { type: 'talk', talk } : null;
    }
    case 'idea': {
      const idea = sanitizeIdea(raw.idea);
      return idea ? { type: 'idea', idea } : null;
    }
    case 'pong':
      return { type: 'pong', serverTime: num(raw.serverTime) ?? 0 };
    default:
      return null;
  }
}
