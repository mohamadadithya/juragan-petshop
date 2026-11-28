import { expect, it } from 'vitest';
import type { RenderAgent } from '@/sim';
import { decodeRenderFrame, encodeRenderFrame, RENDER_BYTES_PER_AGENT } from '@/worker/protocol';

const agents: RenderAgent[] = [
  {
    id: 0,
    kind: 'owner',
    gender: 'female',
    x: 9,
    y: 7,
    state: 'WORKING',
    facing: 'left',
    emote: 'none',
  },
  {
    id: 12,
    kind: 'customer',
    gender: 'male',
    x: 5.5,
    y: 10,
    state: 'LEAVING_ANGRY',
    facing: 'down',
    emote: 'angry',
  },
  {
    id: 13,
    kind: 'cashier',
    gender: 'female',
    x: 3,
    y: 6,
    state: 'BROWSING',
    facing: 'up',
    emote: 'confused',
  },
];

it('packs 24 bytes per agent plus the tick header (PLAN section 8)', () => {
  const frame = encodeRenderFrame(4321, agents);
  expect(RENDER_BYTES_PER_AGENT).toBe(24);
  expect(frame.byteLength).toBe(4 + RENDER_BYTES_PER_AGENT * agents.length);
});

it('decodes back to the same agents and tick', () => {
  expect(decodeRenderFrame(encodeRenderFrame(4321, agents).buffer)).toEqual({
    tick: 4321,
    agents,
  });
});
