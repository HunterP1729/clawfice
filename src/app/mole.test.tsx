// @vitest-environment jsdom
/** A round with the Mole, wired to the real stores. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AgentSnapshot, ReviewItem } from '../../shared/protocol.ts';
import { pickMole, shownPlant, useMole } from '../state/mole.ts';
import { useReviewed } from '../state/reviewed.ts';
import { useOfficeStore, type DataMode } from '../state/store.ts';
import { MoleVerdict } from './MoleVerdict.tsx';
import { ReaderPanel } from './ReaderPanel.tsx';
import { ReviewTab } from './ReviewTab.tsx';
import { SettingsPopover } from './SettingsPopover.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const agent = (name: string, over: Partial<AgentSnapshot> = {}): AgentSnapshot => ({
  key: name, sessionId: name, provider: 'demo', kind: 'main', shortId: 'x', name, color: '#77DD77', deskIndex: 0, state: 'done',
  stateSince: 0, createdAt: 0, lastEventAt: 0, toolCount: 0, errorCount: 0, recent: [], simulated: true, ...over,
});
const item = (id: string): ReviewItem => ({
  id, ts: 1, agentKey: 'Ada', agentName: 'Ada', color: '#77DD77', provider: 'demo', sessionId: 'demo-backend', simulated: true,
  receipt: { status: 'untested', ts: 1, files: 1, checks: [] }, clashes: [], unbacked: 0,
});

let container: HTMLDivElement;
let root: Root;
const text = () => container.textContent ?? '';
const find = (match: string) => [...container.querySelectorAll('button')].find((el) => (el.getAttribute('aria-label') ?? el.textContent)?.includes(match));
const click = (match: string) =>
  act(() => {
    const b = find(match);
    if (!b) throw new Error(`button "${match}" not found`);
    b.click();
  });
const pickLine = (i: number) => act(() => container.querySelector<HTMLButtonElement>(`[data-line="${i}"]`)!.click());
/** `rand` 0 always plants, 0.99 never does (until the Mole has been quiet for too long). */
const open = (id: string, rand = 0) => act(() => useMole.getState().open(item(id), () => rand));
const reading = () => useMole.getState().reading!;

function start(mode: DataMode = 'demo') {
  const s = useOfficeStore.getState();
  s.setConnection({ mode, status: 'open', attempts: 0, providers: [] });
  s.setReviews([item('r1')]);
  act(() =>
    root.render(
      <>
        <ReviewTab />
        <ReaderPanel />
        <MoleVerdict />
      </>,
    ),
  );
}

beforeEach(() => {
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  useOfficeStore.getState().clearAll();
  useOfficeStore.getState().upsertAgent(agent('Ada'));
  useOfficeStore.getState().upsertAgent(agent('Kit'));
  useReviewed.setState({ reviewed: {} });
  useMole.getState().reset();
  useMole.setState({ enabled: false, rounds: [] });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('reading a change', () => {
  it('shows nothing of the Mole until it is switched on in the settings', () => {
    expect(useMole.getInitialState().enabled).toBe(false);
    start();
    expect(text()).not.toContain('The Mole');
    expect(find('Read the change')).toBeUndefined();
    act(() => root.render(<SettingsPopover onClose={() => {}} />));
    const toggle = () => container.querySelector<HTMLButtonElement>('#set-mole')!;
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    act(() => toggle().click());
    start();
    click('Read the change');
    expect(reading().item.id).toBe('r1');
  });

  it('is only there in demo mode', () => {
    useMole.getState().setEnabled(true);
    start('live');
    expect(text()).not.toContain('The Mole');
    expect(find('Read the change')).toBeUndefined();
    act(() => root.render(<SettingsPopover onClose={() => {}} />));
    expect(container.querySelector('#set-mole')).toBeNull();
  });
});

describe('the Mole', () => {
  beforeEach(() => useMole.getState().setEnabled(true));

  it('takes a bow when its bug is approved, and says what it was', () => {
    start();
    open('r1');
    const { plant } = reading();
    click('Approve');
    const { verdict, rounds } = useMole.getState();
    expect(verdict).toMatchObject({ outcome: 'missed', moleKey: 'Kit', moleName: 'Kit' });
    expect(rounds).toMatchObject([{ kind: plant!.kind, caught: false }]);
    expect(text()).toContain('You approved a bug from the Mole');
    expect(text()).toContain(plant!.was.trim());
    expect(text()).toContain('Caught 0 of 1');
    expect(JSON.parse(localStorage.getItem('clawfice:mole:v1')!)).toEqual({ enabled: true, rounds });
  });

  it('is found by picking the line, and the work still waits for a real decision', () => {
    start();
    open('r1');
    const { plant, sample } = reading();
    pickLine(plant!.at[0]);
    click('This line is wrong');
    expect(useMole.getState().verdict?.outcome).toBe('caught');
    expect(useReviewed.getState().reviewed).toEqual({});
    click('Read what the agent wrote');
    expect(shownPlant(reading(), true)).toBeNull();
    expect(container.querySelectorAll('[data-line]')).toHaveLength(sample.lines.filter((l) => l.type !== 'del').length);
    expect(text()).toContain('without the bug');
    click('Approve');
    expect(useMole.getState().verdict).toBeNull();
    expect(useMole.getState().rounds).toHaveLength(1);
  });

  it('answers a wrong line the same way whether or not something is planted', () => {
    start();
    for (const [id, rand] of [['r1', 0], ['r2', 0.99]] as const) {
      open(id, rand);
      const at = reading().plant?.at ?? [];
      const wrong = [...container.querySelectorAll<HTMLElement>('[data-line]')].map((b) => Number(b.dataset.line)).find((i) => !at.includes(i))!;
      pickLine(wrong);
      click('This line is wrong');
      expect(text()).toMatch(/The Mole did not touch line \d+/);
      expect(useMole.getState().rounds).toHaveLength(0);
    }
  });

  it('shows the same change again after closing, and shows up at the latest every third time', () => {
    open('r1', 0.99);
    open('r2', 0.99);
    expect(reading().plant).toBeNull();
    open('r3', 0.99);
    const { plant } = reading();
    expect(plant).not.toBeNull();
    act(() => useMole.getState().close());
    open('r3', 0);
    expect(reading().plant).toBe(plant);
  });

  it('is gone as soon as it is switched off', () => {
    start();
    open('r1');
    expect(shownPlant(reading(), true)).not.toBeNull();
    act(() => useMole.getState().setEnabled(false));
    expect(useMole.getState()).toMatchObject({ reading: null, verdict: null, rounds: [] });
    expect(text()).not.toContain('The Mole');
  });

  it('is played by someone in the office, not the author if it can be helped', () => {
    expect(pickMole([agent('Ada'), agent('Kit'), agent('Gone', { state: 'disconnected' })], 'Ada', () => 0.99)?.name).toBe('Kit');
    expect(pickMole([agent('Ada')], 'Ada')?.name).toBe('Ada');
    expect(pickMole([], 'Ada')).toBeNull();
  });
});
