// @vitest-environment jsdom
/** Review tab, handoff list and merge risks, wired to the real stores. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AgentSnapshot, Receipt, ReviewItem } from '../../shared/protocol.ts';
import { translate } from '../i18n/index.ts';
import { handoffText } from '../office/review/handoffText.ts';
import { folderLevels, MAX_FOLDERS } from '../office/review/folders.ts';
import { isReviewed, MAX_REVIEWED, parseReviewed, useReviewed } from '../state/reviewed.ts';
import { useOfficeStore } from '../state/store.ts';
import { DetailPanel } from './DetailPanel.tsx';
import { Sidebar } from './Sidebar.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const agent = (name: string, over: Partial<AgentSnapshot> = {}): AgentSnapshot => ({
  key: `c:${name}`, sessionId: name, provider: 'claude-code', kind: 'main', shortId: 'x', name, color: '#77DD77', deskIndex: 0, state: 'done',
  stateSince: 0, createdAt: 0, lastEventAt: 0, toolCount: 0, errorCount: 0, recent: [], simulated: false, projectName: 'shop', ...over,
});
const receipt = (status: Receipt['status'], over: Partial<Receipt> = {}): Receipt => ({ status, ts: 1, files: 2, checks: [], ...over });
const item = (name: string, status: Receipt['status'], over: Partial<ReviewItem> = {}): ReviewItem => ({
  id: `rev-${name}`, ts: 1, agentKey: `c:${name}`, agentName: name, color: '#77DD77', provider: 'claude-code', sessionId: name, projectName: 'shop',
  receipt: receipt(status), clashes: [], unbacked: 0, ...over,
});

let container: HTMLDivElement;
let root: Root;
const text = () => container.textContent ?? '';
const button = (match: string) => {
  const b = [...container.querySelectorAll('button')].find((el) => (el.getAttribute('aria-label') ?? el.textContent)?.includes(match));
  if (!b) throw new Error(`button "${match}" not found`);
  return b;
};
const click = (match: string) => act(() => button(match).click());
const showSidebar = (docked = true, open = true, onClose = () => {}) => act(() => root.render(<Sidebar mode="live" open={open} docked={docked} onClose={onClose} />));

beforeEach(() => {
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const s = useOfficeStore.getState();
  s.clearAll();
  s.updateSettings({ locale: 'en', sidebarOpen: true });
  s.setConnection({ mode: 'live', status: 'open', attempts: 0, providers: [] });
  useOfficeStore.setState({ cameraCommand: null });
  useReviewed.setState({ reviewed: {}, tab: 'agents', drawer: false });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('review tab', () => {
  it('says so when there is nothing to review', () => {
    showSidebar();
    click('Review');
    expect(text()).toContain('Nothing to review.');
  });

  it('counts open items and lists the riskiest first, with reasons in plain words', () => {
    const clash = { id: 'c', fileName: 'cart.ts', others: ['Bob'] };
    useOfficeStore.getState().setReviews([
      item('Ada', 'verified'),
      item('Kit', 'untested', { clashes: [clash], receipt: receipt('untested', { claimed: true }) }),
    ]);
    showSidebar();
    expect(button('Review').textContent).toContain('2 to review');
    click('Review');
    const rows = [...container.querySelectorAll('ol[aria-label^="Finished work"] > li')].map((l) => l.textContent ?? '');
    expect(rows[0]).toContain('Kit');
    expect(rows[0]).toContain('Look first');
    expect(rows[0]).toContain('no run seen here backs that up');
    expect(rows[0]).toContain('cart.ts: also changed by Bob');
    expect(rows[1]).toContain('Low risk');
  });

  it('marks work as reviewed, remembers it, and can undo', () => {
    useOfficeStore.getState().setReviews([item('Ada', 'untested')]);
    showSidebar();
    click('Review');
    click('Mark the work of Ada');
    expect(text()).toContain('All reviewed.');
    expect(document.activeElement?.textContent).toBe('Undo');
    expect(parseReviewed(localStorage.getItem('agent-office-3d:reviewed:v1'))).toHaveProperty('rev-Ada');
    click('Undo');
    expect(text()).not.toContain('All reviewed.');
    click('Mark the work of Ada');
    click('Show reviewed (1)');
    click('Put the work of Ada back');
    expect(button('Review').textContent).toContain('1 to review');
  });

  it('brings reviewed work back when it got riskier', () => {
    const before = item('Ada', 'verified');
    useReviewed.getState().mark(before);
    const { reviewed } = useReviewed.getState();
    expect(isReviewed(before, reviewed)).toBe(true);
    expect(isReviewed({ ...before, clashes: [{ id: 'c', others: ['Bob'] }] }, reviewed)).toBe(false);
  });

  it('follows the filters, and only links to agents that are still here', () => {
    const s = useOfficeStore.getState();
    s.upsertAgent(agent('Ada'));
    s.setReviews([item('Ada', 'untested'), item('Gone', 'untested'), item('Bob', 'failed', { projectName: 'docs' })]);
    s.setFilters({ project: 'shop' });
    showSidebar();
    click('Review');
    expect(text()).not.toContain('Bob');
    expect([...container.querySelectorAll('button')].some((b) => b.textContent === 'Gone')).toBe(false);
    act(() => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Ada')?.click());
    expect(useOfficeStore.getState()).toMatchObject({ selectedKey: 'c:Ada', cameraCommand: { type: 'focus', key: 'c:Ada' } });
  });

  it('opens from the 3D desk, also as a drawer on small screens', () => {
    showSidebar(false, false);
    expect(text()).toBe('');
    act(() => useReviewed.getState().openReview());
    expect(text()).toContain('Nothing to review.');
    click('Hide');
    expect(text()).toBe('');
  });

  it('survives bad storage and stays small', () => {
    for (const raw of [null, '', '{', '{"a":1}', '[1,["x"],["y","2"]]']) expect(parseReviewed(raw)).toEqual({});
    const many = Array.from({ length: MAX_REVIEWED + 5 }, (_, i) => [`r${i}`, 1]);
    expect(Object.keys(parseReviewed(JSON.stringify(many)))).toHaveLength(MAX_REVIEWED);
  });
});

describe('review desk pile', () => {
  it('has the riskiest on top and stops growing', () => {
    expect(folderLevels([item('a', 'failed'), item('b', 'verified')])).toEqual(['low', 'high']);
    expect(folderLevels(Array.from({ length: 20 }, (_, i) => item(`${i}`, 'verified')))).toHaveLength(MAX_FOLDERS);
  });
});

describe('handoff verdicts', () => {
  const test = (result: 'passed' | 'failed' | 'unclear', stale = false) => [{ kind: 'test' as const, result, ts: 1, stale }];
  it.each([
    [receipt('verified', { checks: test('passed'), claimed: true }), 'Tests passed'],
    [receipt('untested'), 'Not tested'],
    [receipt('untested', { claimed: true }), 'Says tests pass, no passing run seen'],
    [receipt('failed', { claimed: true, checks: test('failed') }), 'Says tests pass, last run failed'],
    [receipt('stale', { claimed: true, checks: test('passed', true) }), 'Says tests pass, code changed since'],
    [receipt('no-changes'), 'No file changes seen'],
  ])('says what was seen', (r, expected) => expect(translate('en', handoffText(r).key)).toBe(expected));

  it('are listed for the lead, also for subagents that left', () => {
    const s = useOfficeStore.getState();
    s.upsertAgent(agent('Ada', { handoffs: [{ ts: 1, fromKey: 'c:Ada:kid', fromName: 'Pip', color: '#7FB8FF', receipt: receipt('untested', { claimed: true }) }] }));
    s.select('c:Ada');
    act(() => root.render(<DetailPanel onClose={() => {}} />));
    expect(text()).toContain('Handed over by subagents');
    expect(text()).toContain('Pip');
    expect(text()).toContain('no passing run seen');
  });
});

describe('merge risks', () => {
  it('read differently from overwrites, and name agents that left', () => {
    const s = useOfficeStore.getState();
    s.upsertAgent(agent('Ada'));
    s.setCollisions([{ id: 'm', agentKeys: ['c:Ada', 'c:gone'], agentNames: ['Ada', 'Kit'], merge: true, since: 1, lastAt: 1, fileName: 'cart.ts', projectName: 'shop' }]);
    showSidebar();
    expect(text()).toContain('May conflict when merged');
    expect(text()).toContain('Kit (left)');
    expect(text()).not.toContain('agents changed the same file');
    act(() => s.removeAgent('c:Ada'));
    expect(text()).toContain('Ada (left)');
    act(() => s.setFilters({ project: 'docs' }));
    expect(text()).not.toContain('May conflict when merged');
  });
});
