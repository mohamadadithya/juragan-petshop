import { Graphics, Text, type Renderer, type Texture } from 'pixi.js';
import type { RenderAgent } from '../sim';
import { INK } from './iso';

// Characters drawn in code (isometric style): feet at the texture's bottom centre.

const SKIN = 0xf1c7a1;
const HAIR = 0x3b2f2a;
const PANTS = 0x4a4f63;
const SHIRTS = [0x3f8f85, 0xe0874b, 0x6c8ed4, 0xd9677e, 0x8fb35a, 0xa678c8] as const;
const OWNER_APRON = 0xe8833a;
const OWNER_SHIRT = 0xfaf4ea;
const EMOTE_COLORS = { happy: 0x2f8a4b, confused: 0xe0a526, angry: 0xc0412f } as const;
const EMOTE_GLYPHS = { happy: '♥', confused: '?', angry: '!' } as const;

export type VisibleEmote = Exclude<RenderAgent['emote'], 'none'>;
export type BodyView = 'front' | 'back';

export interface AgentTextures {
  customers: Record<BodyView, Texture>[];
  owner: Record<BodyView, Texture>;
  emote: Record<VisibleEmote, Texture>;
}

/** A small person: shadow, legs, rounded body, head; the back view hides the face. */
function person(
  renderer: Renderer,
  resolution: number,
  shirt: number,
  view: BodyView,
  apron?: number,
): Texture {
  const figure = new Graphics()
    .ellipse(0, 0, 10, 4.5)
    .fill({ color: 0x000000, alpha: 0.18 })
    .roundRect(-5, -11, 4, 11, 2)
    .fill(PANTS)
    .roundRect(1, -11, 4, 11, 2)
    .fill(PANTS)
    .roundRect(-7.5, -27, 15, 18, 6)
    .fill(shirt)
    .stroke({ color: INK, width: 1, alpha: 0.35 });
  if (apron !== undefined) figure.roundRect(-5.5, -22, 11, 13, 3).fill(apron);
  figure.circle(0, -33, 7).fill(SKIN).stroke({ color: INK, width: 1, alpha: 0.35 });
  if (view === 'back') {
    figure.circle(0, -34, 7.2).fill(HAIR);
  } else {
    figure.arc(0, -34, 7.2, Math.PI, 0).fill(HAIR).circle(3, -32.5, 1.1).fill(INK);
  }
  const texture = renderer.generateTexture({ target: figure, resolution });
  figure.destroy();
  return texture;
}

function emoteTexture(renderer: Renderer, resolution: number, emote: VisibleEmote): Texture {
  const bubble = new Graphics()
    .circle(0, 0, 9)
    .fill(0xffffff)
    .stroke({ color: EMOTE_COLORS[emote], width: 2 });
  const glyph = new Text({
    text: EMOTE_GLYPHS[emote],
    style: { fontSize: 13, fontWeight: '700', fill: EMOTE_COLORS[emote] },
  });
  glyph.anchor.set(0.5);
  bubble.addChild(glyph);
  const texture = renderer.generateTexture({ target: bubble, resolution });
  bubble.destroy({ children: true });
  return texture;
}

/** All character and emote textures, rendered at `resolution` so they stay sharp when zoomed. */
export function createAgentTextures(renderer: Renderer, resolution: number): AgentTextures {
  const views = (shirt: number, apron?: number) => ({
    front: person(renderer, resolution, shirt, 'front', apron),
    back: person(renderer, resolution, shirt, 'back', apron),
  });
  return {
    customers: SHIRTS.map((shirt) => views(shirt)),
    owner: views(OWNER_SHIRT, OWNER_APRON),
    emote: {
      happy: emoteTexture(renderer, resolution, 'happy'),
      confused: emoteTexture(renderer, resolution, 'confused'),
      angry: emoteTexture(renderer, resolution, 'angry'),
    },
  };
}
