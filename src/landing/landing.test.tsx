// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain JavaScript, without types
import { sanitizePayload } from '../../integrations/claude-code/hook.mjs';
import { parseHash, wantsMoleSwitch } from '../Router.tsx';
import { useMole } from '../state/mole.ts';
import { copyToClipboard } from './clipboard.ts';
import Landing from './Landing.tsx';
import { ADDED, DROPPED, EVENT } from './Privacy.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('clipboard helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('uses the async Clipboard API when available', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await expect(copyToClipboard('npm start')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('npm start');
  });

  it('falls back to execCommand when the Clipboard API fails', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const exec = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true });
    await expect(copyToClipboard('npm run setup')).resolves.toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');
    expect(document.querySelector('textarea')).toBeNull();
  });
});

describe('<Landing />', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    // jsdom has no WebGL: report "unsupported" quietly instead of logging "not implemented".
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  beforeEach(async () => {
    window.location.hash = '';
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<Landing />));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it('renders every navigable section', () => {
    for (const id of ['features', 'install', 'privacy', 'faq', 'credits']) {
      expect(document.getElementById(id), id).not.toBeNull();
    }
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    // Nav anchors point at real sections.
    const hrefs = [...container.querySelectorAll('nav a[href^="#"]')].map((a) => a.getAttribute('href')!);
    for (const href of hrefs.filter((h) => h !== '#/' && h !== '#main')) {
      expect(document.getElementById(href.slice(1)), href).not.toBeNull();
    }
  });

  it('says that the agents on the page are simulated', () => {
    expect(document.getElementById('features')?.textContent).toContain('The agents on this page are simulated');
  });

  it('shows the command that connects the chosen agent', async () => {
    const install = document.getElementById('install')!;
    expect(install.textContent).toContain('npm run setup');
    await act(async () => install.querySelector<HTMLInputElement>('input[value="codex"]')!.click());
    expect(install.textContent).toContain('npm run agents:install -- codex');
    expect(install.textContent).not.toContain('npm run setup');
  });

  it('tells the truth about what the hook passes on', () => {
    const sent = sanitizePayload(EVENT, {}) as Record<string, unknown>;
    const { tool_detail, ...rest } = sent;
    const kept = Object.fromEntries(Object.entries(EVENT).filter(([k]) => !DROPPED.includes(k)));
    expect(rest).toEqual(kept);
    expect(tool_detail).toEqual(ADDED);
  });

  it('shows no text key in place of its text', () => {
    expect(container.innerHTML).not.toMatch(/landing\.[a-z]/);
  });

  it('opens the demo office from the hero', async () => {
    const button = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('Walk into the demo'));
    expect(button).toBeDefined();
    await act(async () => button!.click());
    expect(window.location.hash).toBe('#/office?demo=1');
  });

  it('shows the Mole on the tour and leads to its switch, without switching it on', async () => {
    const mole = document.getElementById('mole')!;
    expect(mole.textContent).toContain('Off until you switch it on in the settings');
    await act(async () => [...mole.querySelectorAll('button')].find((b) => b.textContent === 'Play it in the demo')!.click());
    expect(window.location.hash).toBe('#/office?demo=1&show=mole');
    expect(parseHash(window.location.hash)).toMatchObject({ name: 'office', mode: 'demo' });
    expect(wantsMoleSwitch()).toBe(true);
    expect(useMole.getState().enabled).toBe(false);
  });

  it('opens external links safely', () => {
    const external = [...container.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')];
    expect(external.length).toBeGreaterThan(5);
    for (const a of external) {
      expect(a.rel).toContain('noopener');
      expect(a.href.startsWith('https://')).toBe(true);
    }
  });
});
