import { Graphics, Text, type Renderer, type Texture } from 'pixi.js';
import type { RenderAgent } from '../sim';

// Placeholder art drawn in code (PLAN section 3): swapped for a CC0 atlas in Phase 6.

export const TILE_SIZE = 32;

const COLORS = {
  customer: 0x1f7a72,
  owner: 0xe8833a,
  outline: 0x2d2a26,
  happy: 0x2f8a4b,
  confused: 0xe0a526,
  angry: 0xc0412f,
  bubble: 0xffffff,
} as const;

const EMOTE_GLYPHS = { happy: '♥', confused: '?', angry: '!' } as const;

export type VisibleEmote = Exclude<RenderAgent['emote'], 'none'>;

export interface AgentTextures {
  body: Record<RenderAgent['kind'], Texture>;
  emote: Record<VisibleEmote, Texture>;
}

/** A round body with a small "nose" pointing down; sprites rotate it to face their direction. */
function bodyTexture(renderer: Renderer, color: number): Texture {
  const radius = TILE_SIZE * 0.32;
  const shape = new Graphics()
    .circle(0, 0, radius)
    .fill(color)
    .stroke({ color: COLORS.outline, width: 2 })
    .poly([-4, radius - 2, 4, radius - 2, 0, radius + 4])
    .fill(COLORS.outline);
  const texture = renderer.generateTexture(shape);
  shape.destroy();
  return texture;
}

function emoteTexture(renderer: Renderer, emote: VisibleEmote): Texture {
  const bubble = new Graphics()
    .circle(0, 0, 9)
    .fill(COLORS.bubble)
    .stroke({ color: COLORS[emote], width: 2 });
  const glyph = new Text({
    text: EMOTE_GLYPHS[emote],
    style: { fontSize: 13, fontWeight: '700', fill: COLORS[emote] },
  });
  glyph.anchor.set(0.5);
  bubble.addChild(glyph);
  const texture = renderer.generateTexture(bubble);
  bubble.destroy({ children: true });
  return texture;
}

export function createAgentTextures(renderer: Renderer): AgentTextures {
  return {
    body: {
      customer: bodyTexture(renderer, COLORS.customer),
      owner: bodyTexture(renderer, COLORS.owner),
    },
    emote: {
      happy: emoteTexture(renderer, 'happy'),
      confused: emoteTexture(renderer, 'confused'),
      angry: emoteTexture(renderer, 'angry'),
    },
  };
}
