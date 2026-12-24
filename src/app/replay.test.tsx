// @vitest-environment jsdom
/** The replay on screen: label, captions, keyboard, the card, and no chat with the past. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { activeReplay, startDemoReplay } from '../data/replay.ts';
import { useOfficeStore } from '../state/store.ts';
import { ChatPanel } from './ChatPanel.tsx';
import { ReplayAwayCard } from './ReplayAwayCard.tsx';
import { ReplayBar } from './ReplayBar.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView ??= () => {};

const END = new Date(2026, 5, 12, 11, 40).getTime();
const store = () => useOfficeStore.getState();
let container: HTMLDivElement;
let root: Root;

const press = (key: string, target: EventTarget = window) =>
  act(() => void target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
const part = (name: string) => container.querySelector(`[data-replay="${name}"]`)?.textContent ?? '';

beforeEach(() => {
  store().clearAll();
  store().updateSettings({ locale: 'en' });
  store().setConnection({ mode: 'demo', status: 'open', attempts: 0, providers: [] });
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  act(() =>
    root.render(
      <>
        <ReplayBar />
        <ReplayAwayCard />
        <ChatPanel onClose={() => {}} />
      </>,
    ),
  );
});

afterEach(() => {
  act(() => {
    activeReplay()?.close(false);
    root.unmount();
  });
  container.remove();
});

describe('replay on screen', () => {
  it('is labelled as a replay with its own time, and captions each moment', () => {
    expect(container.textContent).toBe('');
    act(() => void startDemoReplay({ end: END, manual: true }));
    expect(part('stamp')).toMatch(/Replay · not live · simulated09:00/);
    for (const m of activeReplay()?.plan.moments ?? []) {
      act(() => activeReplay()?.seek(m.second + 0.1));
      expect(part('caption')).toContain(m.agentName);
    }
    act(() => activeReplay()?.seek(99));
    expect(part('caption')).toBe('That was it. 2 pieces of work still need a look.');
    act(() => store().updateSettings({ locale: 'pt-BR' }));
    expect(part('stamp')).toContain('não é ao vivo');
  });

  it('works from the keyboard, but not while typing', () => {
    act(() => void startDemoReplay({ end: END, manual: true }));
    press(' ');
    expect(store().replay?.playing).toBe(true);
    press(' ');
    expect(store().replay?.playing).toBe(false);
    press('n');
    const first = store().replay?.moments[0].second as number;
    expect(store().replay?.second).toBeCloseTo(first - 0.9);
    press('ArrowRight');
    expect(store().replay?.second).toBeCloseTo(first + 1.1);
    press('ArrowLeft');
    press('p');
    expect(store().replay?.second).toBe(0);
    const input = container.appendChild(document.createElement('textarea'));
    press('n', input);
    expect(store().replay?.second).toBe(0);
  });

  it('does not let you write to an agent of the past', () => {
    act(() => void startDemoReplay({ end: END, manual: true }));
    act(() => activeReplay()?.seek(3));
    act(() => store().openChat('demo:away-shop'));
    expect(container.querySelector('textarea')?.disabled).toBe(true);
    expect(container.textContent).toContain('This is a replay.');
  });

  it('counts what was missed on the card, which goes away on request', () => {
    act(() => store().setAway({ from: END - 3_600_000, missingUntil: END, summary: { finished: 3, unproven: 2, errors: 1, collisions: 0 }, simulated: false }));
    expect([...container.querySelectorAll('dl > div')].map((d) => `${d.querySelector('dd')?.textContent} ${d.querySelector('dt')?.textContent}`)).toEqual(['3 finished', '2 unproven', '1 errors', '0 file clashes']);
    expect(part('card')).toContain('only remembers from 11:40');
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Dismiss"]')?.click());
    expect(part('card')).toBe('');
    act(() => store().setReplayNotice('unsupported'));
    expect(part('card')).toContain('older than this page');
  });
});
