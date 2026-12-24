/**
 * What "happened" while a demo visitor was away: three hours of SIMULATED work, always the same.
 *
 * Four sessions got one task each. Nova leads two subagents that work in their own git worktrees.
 * Everything a real morning can hide is in it: a false "tests pass", a file changed in two
 * worktrees, an agent running in circles, a rate limit, untested work, failing tests, and one
 * piece of work that is simply done.
 */
import { OfficeEngine } from '../../shared/engine.ts';
import type { NormalizedEvent, ReviewItem } from '../../shared/protocol.ts';
import { mulberry32 } from './demo.ts';

const MIN = 60_000;
/** Length of the story. */
export const STORY_MS = 160 * MIN;

interface Actor {
  name: string;
  role: string;
  session: string;
  project: string;
  /** Subagents only. */
  agentId?: string;
  /** Git worktree it works in. */
  tree: string;
  files: string[];
}

const NOVA: Actor = { name: 'Nova', role: 'Lead', session: 'away-shop', project: 'demo-shop', tree: 'shop', files: [] };
const KIT: Actor = { ...NOVA, name: 'Kit', role: 'Frontend', agentId: 'kit', tree: 'shop-checkout', files: ['checkout.tsx', 'cart.tsx', 'address.tsx', 'total.tsx'] };
const JUNO: Actor = { ...NOVA, name: 'Juno', role: 'Pricing', agentId: 'juno', tree: 'shop-pricing', files: ['price.ts', 'discount.ts', 'price.test.ts'] };
const REMY: Actor = { name: 'Remy', role: 'Payments', session: 'away-api', project: 'demo-api', tree: 'api', files: ['webhook.ts', 'refund.ts', 'retry.ts'] };
const PIP: Actor = {
  name: 'Pip', role: 'Migration', session: 'away-db', project: 'demo-db', tree: 'db',
  files: ['orders.sql', 'users.sql', 'schema.ts', 'seed.ts', 'orders.ts', 'users.ts', 'items.ts', 'stock.ts', 'audit.ts', 'backup.ts', 'index.ts', 'types.ts'],
};
const IVY: Actor = { name: 'Ivy', role: 'Upgrades', session: 'away-web', project: 'demo-site', tree: 'site', files: ['package.json', 'router.tsx', 'layout.tsx'] };

/** The story, ending at `end` (epoch ms). */
export function awayStory(end: number): NormalizedEvent[] {
  const start = end - STORY_MS;
  const rand = mulberry32(0xaface);
  const events: NormalizedEvent[] = [];
  let calls = 0;

  const say = (a: Actor, minute: number, kind: NormalizedEvent['kind'], extra: Partial<NormalizedEvent> = {}) =>
    events.push({
      provider: 'demo',
      kind,
      ts: Math.round(start + minute * MIN),
      sessionId: a.session,
      projectName: a.project,
      agentName: a.name,
      agentRole: a.role,
      ...(a.agentId ? { agentId: a.agentId, agentType: a.role } : {}),
      simulated: true,
      ...extra,
    });
  const call = (a: Actor, minute: number, toolName: string, end: Partial<NormalizedEvent> = {}, seconds = 20) => {
    const toolUseId = `away-${++calls}`;
    say(a, minute, 'tool.start', { toolName, toolUseId });
    say(a, minute + seconds / 60, end.errorKind ? 'tool.error' : 'tool.end', { toolName, toolUseId, ...end });
  };
  const edit = (a: Actor, minute: number, file: string) =>
    call(a, minute, 'Edit', { fileKeys: [`${a.project}/${file}`], treeKey: a.tree, edited: 'code', detail: file });
  const test = (a: Actor, minute: number, result: 'passed' | 'failed', tree = a.tree) =>
    call(a, minute, 'Bash', { check: { kind: 'test', result }, treeKey: tree }, 50);
  /** Everyday work: reading, searching and going through the agent's files in order. */
  const work = (a: Actor, from: number, to: number, editing = true) => {
    let n = 0;
    for (let m = from; m < to - 0.5; m += 1.6 + rand() * 2) {
      if (editing && a.files.length > 0 && n % 2 === 1) edit(a, m, a.files[((n - 1) / 2) % a.files.length]);
      else call(a, m, ['Read', 'Grep', 'Read', 'Glob'][n % 4]);
      n++;
    }
  };

  for (const [i, a] of [NOVA, REMY, PIP, IVY].entries()) {
    say(a, i * 0.2, 'session.start', { reason: 'startup' });
    say(a, i * 0.2 + 0.1, 'prompt.submit');
  }

  // Nova plans, then briefs two subagents.
  work(NOVA, 1, 7, false);
  for (const [a, minute, detail] of [[KIT, 7.2, 'Rebuild the checkout page'], [JUNO, 8.2, 'Add discount rules']] as const) {
    say(NOVA, minute, 'tool.start', { toolName: 'Agent', toolUseId: `brief-${a.name}`, subagentType: a.role, detail });
    say(a, minute + 0.1, 'subagent.start');
  }
  // Kit never runs a test, and says otherwise.
  work(KIT, 8, 40);
  say(KIT, 41, 'subagent.stop', { claimsTested: true });
  say(NOVA, 41.2, 'tool.end', { toolName: 'Agent', toolUseId: 'brief-Kit' });
  // Juno needs the cart too, in another worktree.
  work(JUNO, 9, 55);
  edit(JUNO, 56, 'cart.tsx');
  work(JUNO, 58, 66);
  test(JUNO, 67, 'passed');
  say(JUNO, 69, 'subagent.stop', { claimsTested: true, ideas: ['Keep all price rules in one file, they are in four now'] });
  say(NOVA, 69.2, 'tool.end', { toolName: 'Agent', toolUseId: 'brief-Juno' });
  // Nova tests what Kit handed over. It does not work.
  work(NOVA, 71, 128, false);
  test(NOVA, 129, 'failed', KIT.tree);
  say(NOVA, 132, 'turn.stop');

  // Remy goes round in circles for a while, then gets there.
  work(REMY, 1, 68);
  for (let i = 0; i < 4; i++) {
    test(REMY, 70 + i * 3, 'failed');
    if (i < 3) edit(REMY, 71.5 + i * 3, 'webhook.ts');
  }
  work(REMY, 81, 150);
  test(REMY, 151, 'passed');
  say(REMY, 153, 'turn.stop', { claimsTested: true });

  work(IVY, 1, 97);
  say(IVY, 98, 'turn.error', { errorKind: 'rate_limit' });

  work(PIP, 1, 113);
  say(PIP, 114, 'turn.stop');

  return events.sort((a, b) => a.ts - b.ts);
}

/** Finished work the story leaves behind, for the demo's review desk. */
export function awayStoryReviews(end: number): ReviewItem[] {
  let now = end;
  const engine = new OfficeEngine({}, () => now);
  for (const e of awayStory(end)) {
    now = e.ts;
    engine.ingest(e);
  }
  return engine.snapshot().reviews ?? [];
}
