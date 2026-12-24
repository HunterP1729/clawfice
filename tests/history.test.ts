import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '../server/app.ts';
import { EventHistory, HISTORY_MAX_AGE_MS } from '../server/core/history.ts';
import { OfficeEngine } from '../shared/engine.ts';
import { TOKEN_HEADER, type NormalizedEvent } from '../shared/protocol.ts';
import { rawRequest } from './helpers/http.ts';
import { isolateHome } from './helpers/tmp.ts';

const T0 = 1_700_000_000_000;
const TOKEN = 'a'.repeat(48);

function setup(max?: number) {
  let now = T0;
  const engine = new OfficeEngine({}, () => now);
  const history = new EventHistory(() => now, max);
  return {
    history,
    advance: (ms: number) => (now += ms),
    add: (extra: Partial<NormalizedEvent> = {}) => {
      const e: NormalizedEvent = { provider: 'claude-code', kind: 'prompt.submit', ts: now, sessionId: 's', projectPath: 'C:/Users/me/secret-shop', projectName: 'shop', ...extra };
      engine.ingest(e);
      history.record(e, engine);
      return engine;
    },
  };
}

describe('event history', () => {
  it('keeps names, never the project path', () => {
    const { history, add } = setup();
    const engine = add();
    add({ kind: 'subagent.start', agentId: 'kid' });
    const { events } = history.read();
    expect(events.map((e) => e.agentName)).toEqual([engine.getAgent('claude-code:s')?.name, engine.getAgent('claude-code:s:kid')?.name]);
    expect(JSON.stringify(events)).not.toContain('secret-shop');
  });

  it('leaves out what the engine ignored', () => {
    const { history, add } = setup();
    add({ kind: 'session.end' });
    expect(history.read().events).toEqual([]);
  });

  it('forgets the oldest events, and says since when it knows', () => {
    const { history, add, advance } = setup(20);
    for (let i = 0; i < 50; i++) {
      add();
      advance(1000);
    }
    expect(history.read().events).toHaveLength(20);
    expect(history.read().since).toBe(T0 + 29_000);
    advance(HISTORY_MAX_AGE_MS);
    expect(history.read()).toMatchObject({ events: [], since: T0 + 49_000 });
  });
});

describe('GET /api/history', () => {
  let server: RunningServer;
  let restore: () => void;
  beforeAll(async () => {
    restore = isolateHome().restore;
    server = await startServer({ port: 0, token: TOKEN, quiet: true, staticDir: null });
  });
  afterAll(async () => {
    await server.close();
    restore();
  });

  it('returns ingested events to the page, without paths or anything a hook should not send', async () => {
    const payload = { hook_event_name: 'UserPromptSubmit', session_id: 's1', cwd: '/home/me/private/shop', prompt: 'SECRET PROMPT' };
    await rawRequest(server.port, {
      method: 'POST',
      path: '/api/events/claude-code',
      headers: { 'content-type': 'application/json', [TOKEN_HEADER]: TOKEN },
      body: JSON.stringify({ v: 1, source: 'hook', ts: Date.now(), payload }),
    });
    const res = await rawRequest(server.port, { path: '/api/history' });
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ v: 1, events: [{ kind: 'prompt.submit', sessionId: 's1', projectName: 'shop' }] });
    expect(res.body).not.toMatch(/SECRET|private/);
  });

  it('is closed to other sites, other hosts and other methods', async () => {
    expect((await rawRequest(server.port, { path: '/api/history', headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await rawRequest(server.port, { path: '/api/history', headers: { host: 'evil.example' } })).status).toBe(403);
    expect((await rawRequest(server.port, { path: '/api/history', method: 'POST' })).status).toBe(405);
  });
});
