import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../state/store.ts';
import { resolveMood } from './mood.ts';

describe('time of day', () => {
  it.each([
    [0, 'night'],
    [5, 'night'],
    [6, 'sunset'],
    [8, 'day'],
    [16, 'day'],
    [17, 'sunset'],
    [20, 'night'],
  ])('auto at %i:00 is %s', (hour, mood) => expect(resolveMood('auto', hour)).toBe(mood));

  it('a fixed choice ignores the clock', () => expect(resolveMood('night', 12)).toBe('night'));

  it('settings saved before this option existed still load', () => {
    const old = { quality: 'low', animations: false };
    expect(sanitizeSettings(old, DEFAULT_SETTINGS)).toMatchObject({ quality: 'low', animations: false, lighting: 'auto' });
    expect(sanitizeSettings({ lighting: 'disco' }, DEFAULT_SETTINGS).lighting).toBe('auto');
    expect(sanitizeSettings({ lighting: 'night' }, DEFAULT_SETTINGS).lighting).toBe('night');
  });
});
