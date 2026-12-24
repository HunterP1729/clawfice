/** Fetches the recent events of the local service (GET /api/history) and validates every one. */
import { PROVIDER_IDS, type NormalizedEvent, type NormalizedEventKind } from '../../shared/protocol.ts';

export type HistoryResult =
  /** `since`: nothing before this is known. */
  | { status: 'ok'; events: NormalizedEvent[]; since: number }
  /** The service is older than this page. */
  | { status: 'unsupported' }
  | { status: 'offline' };

const KINDS: readonly NormalizedEventKind[] = [
  'session.start', 'session.end', 'prompt.submit', 'tool.start', 'tool.end', 'tool.error', 'permission.request', 'permission.denied',
  'notification', 'turn.stop', 'turn.error', 'subagent.start', 'subagent.stop', 'compact', 'task.created', 'task.completed',
];
const TEXTS = [
  'agentId', 'agentType', 'projectName', 'toolName', 'toolUseId', 'detail', 'treeKey', 'callKey', 'messageTo', 'messageText', 'subagentType',
  'notificationType', 'reason', 'errorKind', 'sessionTitle', 'model', 'agentName', 'agentRole',
] as const;
const CHECK_KINDS: readonly unknown[] = ['test', 'typecheck', 'lint', 'build'];
const CHECK_RESULTS: readonly unknown[] = ['passed', 'failed', 'unclear'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown[]) => v.filter((x): x is string => typeof x === 'string');

export function sanitizeEvent(raw: unknown): NormalizedEvent | null {
  if (!isObj(raw)) return null;
  const { ts, sessionId } = raw;
  const kind = KINDS.find((k) => k === raw.kind);
  const provider = PROVIDER_IDS.find((p) => p === raw.provider);
  if (!kind || !provider || typeof sessionId !== 'string' || !sessionId || typeof ts !== 'number' || !Number.isFinite(ts)) return null;
  const ev: NormalizedEvent = { provider, kind, ts, sessionId };
  for (const key of TEXTS) {
    const v = raw[key];
    if (typeof v === 'string' && v) ev[key] = v;
  }
  if (Array.isArray(raw.fileKeys)) ev.fileKeys = strings(raw.fileKeys);
  if (Array.isArray(raw.ideas)) ev.ideas = strings(raw.ideas);
  if (raw.edited === 'code' || raw.edited === 'docs') ev.edited = raw.edited;
  if (isObj(raw.check) && CHECK_KINDS.includes(raw.check.kind) && CHECK_RESULTS.includes(raw.check.result)) {
    ev.check = { kind: raw.check.kind, result: raw.check.result } as NormalizedEvent['check'];
  }
  if (isObj(raw.launched) && typeof raw.launched.agentId === 'string' && typeof raw.launched.name === 'string') {
    ev.launched = { agentId: raw.launched.agentId, name: raw.launched.name };
  }
  if (raw.claimsTested === true) ev.claimsTested = true;
  if (raw.isInterrupt === true) ev.isInterrupt = true;
  if (raw.simulated === true) ev.simulated = true;
  return ev;
}

export async function fetchHistory(): Promise<HistoryResult> {
  let body: unknown;
  try {
    const res = await fetch('/api/history', { headers: { accept: 'application/json' }, cache: 'no-store' });
    // The dev server answers 5xx when the service behind it is down.
    if (res.status >= 500) return { status: 'offline' };
    if (!res.ok) return { status: 'unsupported' };
    body = await res.json();
  } catch {
    return { status: 'offline' };
  }
  if (!isObj(body) || body.v !== 1 || !Array.isArray(body.events)) return { status: 'unsupported' };
  return { status: 'ok', since: typeof body.since === 'number' ? body.since : 0, events: body.events.flatMap((e) => sanitizeEvent(e) ?? []) };
}
