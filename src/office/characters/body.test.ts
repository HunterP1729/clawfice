import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildBody } from './body.ts';
import { lookFor, type HairStyle } from './look.ts';

const colorsOf = (g: THREE.BufferGeometry) => {
  const a = g.attributes.color as THREE.BufferAttribute;
  const out = new Set<string>();
  for (let i = 0; i < a.count; i++) out.add(new THREE.Color(a.getX(i), a.getY(i), a.getZ(i)).getHexString());
  return out;
};
const hex = (c: string) => new THREE.Color(c).getHexString();

describe('merged character body', () => {
  it.each<HairStyle>(['short', 'bun', 'beanie', 'cap', 'curly', 'long', 'bald'])('keeps every colour (%s)', (hair) => {
    const look = { ...lookFor('agent-1'), hair, accessory: 'headset' as const };
    const b = buildBody(look, '#ff8800');
    expect(colorsOf(b.leg)).toEqual(new Set([hex(look.pants), hex(look.shoes)]));
    expect(colorsOf(b.arm)).toEqual(new Set([hex('#ff8800'), hex(look.skin)]));
    expect(colorsOf(b.torso).has(hex('#ff8800'))).toBe(true);
    const head = colorsOf(b.head);
    expect(head.has(hex(look.skin))).toBe(true);
    if (hair !== 'bald') expect(head.has(hex(hair === 'beanie' || hair === 'cap' ? look.hatColor : look.hairColor))).toBe(true);
  });

  it('marks only the shirt for the selection glow', () => {
    const { arm, leg } = buildBody(lookFor('agent-2'), '#ff8800');
    const flags = (g: THREE.BufferGeometry) => new Set(Array.from(g.attributes.shirt.array));
    expect(flags(arm)).toEqual(new Set([0, 1]));
    expect(flags(leg)).toEqual(new Set([0]));
  });
});
