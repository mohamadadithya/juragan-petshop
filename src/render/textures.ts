import { Graphics, Text, type Renderer, type Texture } from 'pixi.js';
import type { Gender, PetKind, ProductId, RenderAgent, StaffRole } from '../sim';
import { INK } from './iso';

// Characters and products drawn in code (isometric style): every texture has its feet or base
// at the bottom centre.

const SKIN = 0xf1c7a1;
const CHEEKS = 0xe89a8a;
const HAIR = 0x3b2f2a;
const PANTS = 0x4a4f63;
const SHIRTS = [0x3f8f85, 0xe0874b, 0x6c8ed4, 0xd9677e, 0x8fb35a, 0xa678c8] as const;
const OWNER_APRON = 0xe8833a;
const OWNER_SHIRT = 0xfaf4ea;
/** Staff uniforms: a shirt with an apron or vest in the role's colour. */
const STAFF_UNIFORMS: Record<StaffRole, { shirt: number; apron: number }> = {
  cashier: { shirt: 0xfaf4ea, apron: 0x2f7f75 },
  stocker: { shirt: 0x4d6a9c, apron: 0xf2c14e },
  groomer: { shirt: 0xfaf4ea, apron: 0xd45d8c },
};
const PET_COATS: Record<PetKind, { fur: number; ears: number }> = {
  cat: { fur: 0xe39a4f, ears: 0xc77a35 },
  dog: { fur: 0xc9a27a, ears: 0x7a5a3c },
};
const EMOTE_COLORS = { happy: 0x2f8a4b, confused: 0xe0a526, angry: 0xc0412f } as const;
const EMOTE_GLYPHS = { happy: '♥', confused: '?', angry: '!' } as const;
const SOFT_OUTLINE = { color: INK, width: 1, alpha: 0.35 };
const LABEL = 0xfdf8ef;
const PRODUCT_COLORS: Record<ProductId, number> = {
  'cat-dry-food-1kg': 0xe0873a,
  'cat-litter-10l': 0x7fb0cf,
  'pet-snack': 0xd16b8a,
  'dog-dry-food-1kg': 0xb07a45,
  'pet-toy': 0x72b356,
  'wet-cat-food': 0x8e6cc4,
  'pet-shampoo': 0x4fb3b0,
  'pet-vitamins': 0xe2b33c,
  'collar-leash': 0xd2553f,
};

export type VisibleEmote = Exclude<RenderAgent['emote'], 'none'>;
export type BodyView = 'front' | 'back';
/** The face follows the emote; no emote is a calm, friendly face. */
export type Expression = RenderAgent['emote'];

const EXPRESSIONS: readonly Expression[] = ['none', 'happy', 'confused', 'angry'];

export interface Outfit {
  front: Record<Expression, Texture>;
  back: Texture;
}

export interface AgentTextures {
  customers: Record<Gender, Outfit[]>;
  owner: Record<Gender, Outfit>;
  staff: Record<StaffRole, Record<Gender, Outfit>>;
  emote: Record<VisibleEmote, Texture>;
  products: Record<ProductId, Texture>;
  pets: Record<PetKind, Texture>;
}

/** An arc as its own path: Pixi would otherwise join it to the previous shape's last point. */
function arcPath(
  figure: Graphics,
  centre: { x: number; y: number },
  radius: number,
  from: number,
  to: number,
): Graphics {
  return figure
    .moveTo(centre.x + Math.cos(from) * radius, centre.y + Math.sin(from) * radius)
    .arc(centre.x, centre.y, radius, from, to);
}

/** Eyes, mouth and cheeks on a head centred at (0, -33), turned slightly to the right. */
function drawFace(figure: Graphics, expression: Expression): void {
  const eyes = [0.6, 4.2] as const;
  figure.circle(eyes[0], -33.5, 1.1).fill(INK).circle(eyes[1], -33.5, 1.1).fill(INK);
  if (expression === 'happy') {
    figure.circle(-1.5, -30.5, 1.4).fill({ color: CHEEKS, alpha: 0.8 });
    arcPath(figure, { x: 2.4, y: -31.2 }, 2.2, 0.15 * Math.PI, 0.85 * Math.PI).stroke({
      color: INK,
      width: 1,
    });
    return;
  }
  if (expression === 'confused') {
    figure.circle(2.6, -30, 1.1).stroke({ color: INK, width: 0.9 });
    figure.moveTo(3, -34.9).lineTo(5.3, -35.5).stroke({ color: INK, width: 0.9 });
    return;
  }
  if (expression === 'angry') {
    arcPath(figure, { x: 2.4, y: -28.6 }, 2, 1.15 * Math.PI, 1.85 * Math.PI).stroke({
      color: INK,
      width: 1,
    });
    figure
      .moveTo(-0.5, -35.4)
      .lineTo(1.6, -34.6)
      .moveTo(5.3, -35.4)
      .lineTo(3.2, -34.6)
      .stroke({ color: INK, width: 1 });
    return;
  }
  arcPath(figure, { x: 2.4, y: -31 }, 1.6, 0.2 * Math.PI, 0.8 * Math.PI).stroke({
    color: INK,
    width: 0.9,
  });
}

/** A small person: shadow, legs, rounded body, head; the front view has a face. */
function person(
  renderer: Renderer,
  resolution: number,
  shirt: number,
  view: { side: BodyView; expression: Expression; gender: Gender },
  apron?: number,
): Texture {
  const figure = new Graphics().ellipse(0, 0, 10, 4.5).fill({ color: 0x000000, alpha: 0.18 });
  // Long hair falls behind the shoulders, so it is drawn before the shirt.
  if (view.gender === 'female') figure.roundRect(-8.2, -39, 16.4, 19, 6).fill(HAIR);
  figure
    .roundRect(-5, -11, 4, 11, 2)
    .fill(PANTS)
    .roundRect(1, -11, 4, 11, 2)
    .fill(PANTS)
    .roundRect(-7.5, -27, 15, 18, 6)
    .fill(shirt)
    .stroke(SOFT_OUTLINE);
  if (apron !== undefined) figure.roundRect(-5.5, -22, 11, 13, 3).fill(apron);
  figure.circle(0, -33, 7).fill(SKIN).stroke(SOFT_OUTLINE);
  if (view.side === 'back') {
    figure.circle(0, -34, 7.2).fill(HAIR);
    // From behind, long hair falls over the shoulders and the back of the shirt.
    if (view.gender === 'female') figure.roundRect(-8.2, -38, 16.4, 18, 6).fill(HAIR);
  } else {
    // Hairline above the brows (brows sit at y -34.6 to -35.5), so expressions stay readable.
    arcPath(figure, { x: 0, y: -35.8 }, 7.2, Math.PI, 2 * Math.PI)
      .closePath()
      .fill(HAIR);
    // Locks on both sides of the face; the face itself stays clear for the expressions.
    if (view.gender === 'female') {
      figure
        .roundRect(-8, -36.5, 2.6, 9, 1.3)
        .fill(HAIR)
        .roundRect(5.4, -36.5, 2.6, 9, 1.3)
        .fill(HAIR);
    }
    drawFace(figure, view.expression);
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

/** A small bone shape, used on dog food and snacks. */
function drawBone(graphics: Graphics, x: number, y: number, color: number): void {
  graphics
    .rect(x - 2.4, y - 0.7, 4.8, 1.4)
    .circle(x - 2.6, y - 0.8, 1)
    .circle(x - 2.6, y + 0.8, 1)
    .circle(x + 2.6, y - 0.8, 1)
    .circle(x + 2.6, y + 0.8, 1)
    .fill(color);
}

/** A food bag with a folded top and a round label. */
function drawBag(graphics: Graphics, color: number): void {
  graphics
    .roundRect(-6, -17, 12, 17, 2)
    .fill(color)
    .stroke(SOFT_OUTLINE)
    .rect(-6, -17, 12, 3)
    .fill({ color: INK, alpha: 0.18 })
    .circle(0, -8, 3.8)
    .fill(LABEL);
}

const PRODUCT_ART: Record<ProductId, (graphics: Graphics) => void> = {
  'cat-dry-food-1kg': (graphics) => {
    drawBag(graphics, PRODUCT_COLORS['cat-dry-food-1kg']);
    graphics
      .ellipse(-0.6, -8, 2, 1.2)
      .fill(PRODUCT_COLORS['cat-dry-food-1kg'])
      .poly([1, -8, 2.8, -9.4, 2.8, -6.6])
      .fill(PRODUCT_COLORS['cat-dry-food-1kg']);
  },
  'cat-litter-10l': (graphics) => {
    graphics
      .roundRect(-6.5, -18, 13, 18, 2)
      .fill(PRODUCT_COLORS['cat-litter-10l'])
      .stroke(SOFT_OUTLINE)
      .roundRect(-2.5, -20.5, 5, 3, 1.2)
      .fill(0x5a8aa8)
      .rect(-4.5, -12, 9, 5)
      .fill(LABEL)
      .circle(-2, -9.5, 0.7)
      .circle(0, -10.2, 0.7)
      .circle(2, -9.4, 0.7)
      .fill(0x9a9a9a);
  },
  'pet-snack': (graphics) => {
    graphics
      .poly([-5, -14, -3.3, -15.5, -1.7, -14, 0, -15.5, 1.7, -14, 3.3, -15.5, 5, -14, 5, 0, -5, 0])
      .fill(PRODUCT_COLORS['pet-snack'])
      .stroke(SOFT_OUTLINE);
    drawBone(graphics, 0, -7, LABEL);
  },
  'dog-dry-food-1kg': (graphics) => {
    drawBag(graphics, PRODUCT_COLORS['dog-dry-food-1kg']);
    drawBone(graphics, 0, -8, PRODUCT_COLORS['dog-dry-food-1kg']);
  },
  'pet-toy': (graphics) => {
    graphics
      .ellipse(0, 0, 5.5, 2)
      .fill({ color: 0x000000, alpha: 0.15 })
      .circle(0, -6, 6)
      .fill(PRODUCT_COLORS['pet-toy'])
      .stroke(SOFT_OUTLINE);
    arcPath(graphics, { x: 0, y: -6 }, 6, -0.25 * Math.PI, 0.75 * Math.PI).stroke({
      color: 0xf2d45c,
      width: 1.6,
    });
  },
  // A flat sachet with a fish.
  'wet-cat-food': (graphics) => {
    graphics
      .roundRect(-6, -11, 12, 11, 1.5)
      .fill(PRODUCT_COLORS['wet-cat-food'])
      .stroke(SOFT_OUTLINE)
      .rect(-6, -11, 12, 2)
      .fill({ color: INK, alpha: 0.18 })
      .ellipse(-0.6, -5, 2.2, 1.3)
      .fill(LABEL)
      .poly([1.2, -5, 3.2, -6.5, 3.2, -3.5])
      .fill(LABEL);
  },
  // A bottle with a cap and a drop on the label.
  'pet-shampoo': (graphics) => {
    graphics
      .roundRect(-4.5, -16, 9, 16, 2.5)
      .fill(PRODUCT_COLORS['pet-shampoo'])
      .stroke(SOFT_OUTLINE)
      .roundRect(-2, -19.5, 4, 4, 1)
      .fill(0x2f7f7c)
      .rect(-3.5, -11, 7, 6)
      .fill(LABEL)
      .circle(0, -7.4, 1.3)
      .fill(PRODUCT_COLORS['pet-shampoo']);
  },
  // A small jar with a white lid and a cross.
  'pet-vitamins': (graphics) => {
    graphics
      .roundRect(-4.5, -12, 9, 12, 1.5)
      .fill(PRODUCT_COLORS['pet-vitamins'])
      .stroke(SOFT_OUTLINE)
      .roundRect(-5, -14.5, 10, 3, 1)
      .fill(LABEL)
      .rect(-0.8, -9, 1.6, 5)
      .rect(-2.5, -7.3, 5, 1.6)
      .fill(LABEL);
  },
  // A coiled collar with a buckle.
  'collar-leash': (graphics) => {
    graphics
      .ellipse(0, 0, 5.5, 2)
      .fill({ color: 0x000000, alpha: 0.15 })
      .circle(0, -6, 5.5)
      .stroke({ color: PRODUCT_COLORS['collar-leash'], width: 2.6 })
      .rect(3.6, -7.5, 3, 3)
      .fill(0xd9c26a);
  },
};

/** A small sitting cat (pointed ears, tail up) or dog (floppy ears), facing the viewer. */
function petTexture(renderer: Renderer, resolution: number, pet: PetKind): Texture {
  const { fur, ears } = PET_COATS[pet];
  const figure = new Graphics().ellipse(0, 0, 7, 3).fill({ color: 0x000000, alpha: 0.18 });
  if (pet === 'cat') figure.roundRect(4, -14, 2.4, 12, 1.2).fill(ears);
  figure.ellipse(0, -5, 6, 5).fill(fur).stroke(SOFT_OUTLINE);
  if (pet === 'cat') {
    figure
      .poly([-5, -13, -4, -18, -1.5, -14])
      .fill(ears)
      .poly([5, -13, 4, -18, 1.5, -14])
      .fill(ears);
  }
  figure.circle(0, -12, 4.6).fill(fur).stroke(SOFT_OUTLINE);
  if (pet === 'dog') {
    figure.ellipse(-4.6, -11, 1.8, 3.4).fill(ears).ellipse(4.6, -11, 1.8, 3.4).fill(ears);
  }
  figure.circle(-1.7, -12.5, 0.8).circle(1.7, -12.5, 0.8).circle(0, -10.6, 0.7).fill(INK);
  const texture = renderer.generateTexture({ target: figure, resolution });
  figure.destroy();
  return texture;
}

function productTexture(renderer: Renderer, resolution: number, productId: ProductId): Texture {
  const graphics = new Graphics();
  PRODUCT_ART[productId](graphics);
  const texture = renderer.generateTexture({ target: graphics, resolution });
  graphics.destroy();
  return texture;
}

/** All textures, rendered at `resolution` so they stay sharp when zoomed in. */
export function createAgentTextures(renderer: Renderer, resolution: number): AgentTextures {
  const outfit = (shirt: number, gender: Gender, apron?: number): Outfit => ({
    front: Object.fromEntries(
      EXPRESSIONS.map((expression) => [
        expression,
        person(renderer, resolution, shirt, { side: 'front', expression, gender }, apron),
      ]),
    ) as Record<Expression, Texture>,
    back: person(renderer, resolution, shirt, { side: 'back', expression: 'none', gender }, apron),
  });
  const perGender = (make: (gender: Gender) => Outfit): Record<Gender, Outfit> => ({
    female: make('female'),
    male: make('male'),
  });
  const productIds = Object.keys(PRODUCT_ART) as ProductId[];
  return {
    customers: {
      female: SHIRTS.map((shirt) => outfit(shirt, 'female')),
      male: SHIRTS.map((shirt) => outfit(shirt, 'male')),
    },
    owner: perGender((gender) => outfit(OWNER_SHIRT, gender, OWNER_APRON)),
    staff: {
      cashier: perGender((gender) =>
        outfit(STAFF_UNIFORMS.cashier.shirt, gender, STAFF_UNIFORMS.cashier.apron),
      ),
      stocker: perGender((gender) =>
        outfit(STAFF_UNIFORMS.stocker.shirt, gender, STAFF_UNIFORMS.stocker.apron),
      ),
      groomer: perGender((gender) =>
        outfit(STAFF_UNIFORMS.groomer.shirt, gender, STAFF_UNIFORMS.groomer.apron),
      ),
    },
    pets: {
      cat: petTexture(renderer, resolution, 'cat'),
      dog: petTexture(renderer, resolution, 'dog'),
    },
    emote: {
      happy: emoteTexture(renderer, resolution, 'happy'),
      confused: emoteTexture(renderer, resolution, 'confused'),
      angry: emoteTexture(renderer, resolution, 'angry'),
    },
    products: Object.fromEntries(
      productIds.map((productId) => [productId, productTexture(renderer, resolution, productId)]),
    ) as Record<ProductId, Texture>,
  };
}
