import { Graphics, Text, type Renderer, type Texture } from 'pixi.js';
import type { RenderAgent } from '../sim';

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
function person(renderer: Renderer, shirt: number, view: BodyView, apron?: number): Texture {
  const g = new Graphics()
    .ellipse(0, 0, 10, 4.5)
    .fill({ color: 0x000000, alpha: 0.18 })
    .roundRect(-5, -11, 4, 11, 2)
    .fill(PANTS)
    .roundRect(1, -11, 4, 11, 2)
    .fill(PANTS)
    .roundRect(-7.5, -27, 15, 18, 6)
    .fill(shirt)
    .stroke({ color: 0x2d2a26, width: 1, alpha: 0.35 });
  if (apron !== undefined) g.roundRect(-5.5, -22, 11, 13, 3).fill(apron);
  g.circle(0, -33, 7).fill(SKIN).stroke({ color: 0x2d2a26, width: 1, alpha: 0.35 });
  if (view === 'back') {
    g.circle(0, -34, 7.2).fill(HAIR);
  } else {
    g.arc(0, -34, 7.2, Math.PI, 0).fill(HAIR).circle(3, -32.5, 1.1).fill(0x2d2a26);
  }
  const texture = renderer.generateTexture({ target: g, resolution: 3 });
  g.destroy();
  return texture;
}

function emoteTexture(renderer: Renderer, emote: VisibleEmote): Texture {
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
  const texture = renderer.generateTexture({ target: bubble, resolution: 3 });
  bubble.destroy({ children: true });
  return texture;
}

const views = (renderer: Renderer, shirt: number, apron?: number) => ({
  front: person(renderer, shirt, 'front', apron),
  back: person(renderer, shirt, 'back', apron),
});

export function createAgentTextures(renderer: Renderer): AgentTextures {
  return {
    customers: SHIRTS.map((shirt) => views(renderer, shirt)),
    owner: views(renderer, OWNER_SHIRT, OWNER_APRON),
    emote: {
      happy: emoteTexture(renderer, 'happy'),
      confused: emoteTexture(renderer, 'confused'),
      angry: emoteTexture(renderer, 'angry'),
    },
  };
}
