import {
  Application,
  Container,
  Graphics,
  Sprite,
  Text,
  type FederatedPointerEvent,
} from 'pixi.js';
import type { PetKind, ProductId, RenderAgent } from '../sim';
import { decodeRenderFrame, type WorldView } from '../worker/protocol';
import {
  clampAxis,
  depthOf,
  diamond,
  goodsShown,
  ISO_TILE,
  project,
  tileAt,
  tileCentre,
} from './iso';
import { floatingTextStart } from './floating';
import { animateFoam, createFoam } from './foam';
import { createPlayback } from './playback';
import {
  createScenery,
  drawGround,
  GOODS_SLOTS,
  GROOMING_TABLE_HEIGHT,
  setStockLabel,
  type Scenery,
} from './scenery';
import { createAgentTextures, type AgentTextures, type BodyView } from './textures';

// The world on a canvas in isometric view (PLAN section 7): a cached ground layer, and one
// depth-sorted layer where walls, shelves and people overlap correctly. Agent sprites are
// pooled; positions are interpolated between RENDER_FRAMEs played back by tick (playback.ts).

const BACKGROUND = 0xeef3e6;
const MAX_RESOLUTION = 2;
const ZOOM_LIMITS = { min: 0.4, max: 3 };
/** Pointer travel (px) before a press counts as dragging the camera rather than a click. */
const DRAG_THRESHOLD = 4;
/** Extra room around the map so tall back walls can always be panned into view. */
const PAN_SLACK = ISO_TILE.height * 2;
const HOVER_RADIUS = 16;
/** Hover targets the body, which stands above the feet the sprite is anchored on. */
const BODY_CENTRE_OFFSET = 20;
const EMOTE_HEIGHT = 48;
/** The foam starts on the pet's back. */
const FOAM_ABOVE_PET = 8;
/** Texts like "+Rp 25.000" rise from above a head and fade out. */
const FLOATING_TEXT = {
  durationMs: 1200,
  risePx: 26,
  /** Starts above the emote bubble. */
  startAbove: EMOTE_HEIGHT + 30,
};
const INCOME_STYLE = {
  fontSize: 13,
  fontWeight: '800',
  fill: 0x2f8a4b,
  stroke: { color: 0xffffff, width: 3 },
} as const;
const STEP_HEIGHT = 2;

// Moving +x on the grid goes down-right on screen (towards the viewer), +y goes down-left.
const FACING_VIEW: Record<RenderAgent['facing'], { view: BodyView; mirrored: boolean }> = {
  right: { view: 'front', mirrored: false },
  down: { view: 'front', mirrored: true },
  left: { view: 'back', mirrored: true },
  up: { view: 'back', mirrored: false },
};

interface Frame {
  tick: number;
  agents: Map<number, RenderAgent>;
}

interface AgentSprite {
  body: Sprite;
  emote: Sprite;
  /** Soap foam, shown over a pet while it is being groomed. */
  foam: Container;
}

const isPet = (kind: RenderAgent['kind']): kind is PetKind => kind === 'cat' || kind === 'dog';

export type HoverListener = (agentId: number | null, clientX: number, clientY: number) => void;

/** Screen pixels covered by UI floating over the canvas (HUD, panels). */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** How full one shelf is, from the latest UI snapshot. */
export interface ShelfStock {
  productId: ProductId;
  units: number;
  capacity: number;
}

/** Moving shelves (PLAN section 6): the picked shelf, or null before one is picked. */
export interface LayoutEdit {
  selectedTile: number | null;
}

/** Colour of the layout-edit marks on the ground. */
const MARK_COLOR = 0xe8833a;

export interface WorldRenderer {
  setWorld(world: WorldView): void;
  /** Shows as many packs on each shelf as its stock allows; an empty shelf looks empty. */
  setShelfStock(stock: readonly ShelfStock[]): void;
  /** Frames the shop inside the part of the canvas the UI does not cover. */
  setInsets(insets: Insets): void;
  pushFrame(buffer: ArrayBuffer): void;
  onHover(listener: HoverListener): void;
  /** Layout editing on or off: marks the picked shelf and the tile under the cursor. */
  setLayoutEdit(edit: LayoutEdit | null): void;
  /** Clicks (not drags) on a tile while editing the layout. */
  onTileClick(listener: (tile: number) => void): void;
  /** Shows a short text (e.g. the income of a sale) rising above someone's head. */
  showFloatingText(agentId: number, text: string): void;
  /** The product art from the shelves as image data URLs, for the stock panel. */
  productIcons(): Promise<Record<ProductId, string>>;
  destroy(): void;
}

interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Screen-space bounds of the given tiles' diamonds. */
function boundsOf(world: WorldView, tiles: readonly number[]): Bounds {
  const corners = tiles.flatMap((tile) => {
    const x = tile % world.width;
    const y = Math.floor(tile / world.width);
    return [project(x, y), project(x + 1, y), project(x + 1, y + 1), project(x, y + 1)];
  });
  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}

const sameBounds = (a: Bounds, b: Bounds) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

const allTiles = (world: WorldView) => world.tiles.map((_, tile) => tile);
const builtTiles = (world: WorldView) =>
  world.tiles.flatMap((kind, tile) => (kind === 'VOID' ? [] : [tile]));

/** Small fixed offset per agent so people on the same tile do not hide each other. */
const spreadOffset = (id: number) => ((((id * 2654435761) >>> 0) % 9) - 4) / 40;

const lerp = (from: number, to: number, alpha: number) => from + (to - from) * alpha;

export async function createWorldRenderer(host: HTMLElement): Promise<WorldRenderer> {
  const app = new Application();
  await app.init({
    resizeTo: host,
    background: BACKGROUND,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio, MAX_RESOLUTION),
    autoDensity: true,
  });
  host.appendChild(app.canvas);

  const camera = new Container();
  const groundLayer = new Container();
  const markLayer = new Graphics();
  const sortedLayer = new Container({ sortableChildren: true });
  // Layout-edit marks above the scenery, so a picked shelf stays visible under its own block,
  // and floating texts on top of everything.
  const floatLayer = new Container();
  camera.addChild(groundLayer, sortedLayer, markLayer, floatLayer);
  const floating: { label: Text; startedAt: number; x: number; y: number }[] = [];
  /** Labels that finished rising, reused so sales do not keep creating texts. */
  const freeLabels: Text[] = [];
  app.stage.addChild(camera);
  app.stage.eventMode = 'static';
  app.stage.hitArea = app.screen;

  // Sharp up to the closest zoom on the densest screen we render for.
  const sharpResolution = MAX_RESOLUTION * ZOOM_LIMITS.max;
  const textures: AgentTextures = createAgentTextures(app.renderer, sharpResolution);
  // PLAN section 7: one sprite pair per agent in the shop; pairs of agents who left are
  // hidden and reused, so the scene never grows with the number of customers ever seen.
  const sprites = new Map<number, AgentSprite>();
  const freeSprites: AgentSprite[] = [];
  let scenery: Scenery = {
    objects: [],
    occluders: [],
    goods: new Map(),
    stockLabels: new Map(),
    shelfBodies: [],
  };
  let shelfStock: readonly ShelfStock[] = [];
  let world: WorldView | null = null;
  const playback = createPlayback<Frame>();
  /** The frame drawn last, for hover. */
  let shown: Frame | null = null;
  let hoverListener: HoverListener = () => {};
  let tileClickListener: (tile: number) => void = () => {};
  let layoutEdit: LayoutEdit | null = null;
  /** Tile under the cursor while editing the layout, -1 for none. */
  let pointedTile = -1;
  let hoveredId: number | null = null;
  let dragFrom: { x: number; y: number; pressX: number; pressY: number } | null = null;
  let insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** Once the player pans or zooms, UI changes no longer move the camera. */
  let cameraMoved = false;

  /** Keeps the map reachable inside the part of the screen the UI leaves free. */
  function clampCamera(): void {
    if (!world) return;
    const bounds = boundsOf(world, allTiles(world));
    const scale = camera.scale.x;
    const visibleX = { start: insets.left, size: app.screen.width - insets.left - insets.right };
    const visibleY = { start: insets.top, size: app.screen.height - insets.top - insets.bottom };
    camera.x = clampAxis(
      camera.x,
      { start: bounds.x * scale, size: bounds.width * scale },
      visibleX,
      PAN_SLACK * scale,
    );
    camera.y = clampAxis(
      camera.y,
      { start: bounds.y * scale, size: bounds.height * scale },
      visibleY,
      PAN_SLACK * scale,
    );
  }

  function fitCamera(): void {
    if (!world) return;
    const bounds = boundsOf(world, builtTiles(world));
    const visibleWidth = Math.max(1, app.screen.width - insets.left - insets.right);
    const visibleHeight = Math.max(1, app.screen.height - insets.top - insets.bottom);
    const scale = Math.min(
      ZOOM_LIMITS.max,
      (visibleWidth * 0.9) / bounds.width,
      (visibleHeight * 0.85) / (bounds.height + ISO_TILE.height * 2),
    );
    camera.scale.set(scale);
    camera.x = insets.left + (visibleWidth - bounds.width * scale) / 2 - bounds.x * scale;
    camera.y = insets.top + (visibleHeight - bounds.height * scale) / 2 - bounds.y * scale;
    clampCamera();
  }

  function refitOrClamp(): void {
    if (cameraMoved) clampCamera();
    else fitCamera();
  }

  function createSprite(): AgentSprite {
    const body = new Sprite();
    body.anchor.set(0.5, 1);
    const emote = new Sprite(textures.emote.happy);
    emote.anchor.set(0.5, 1);
    const foam = createFoam();
    sortedLayer.addChild(body, emote, foam);
    return { body, emote, foam };
  }

  function spriteFor(agentId: number): AgentSprite {
    const existing = sprites.get(agentId);
    if (existing) return existing;
    const sprite = freeSprites.pop() ?? createSprite();
    sprite.body.visible = true;
    sprites.set(agentId, sprite);
    return sprite;
  }

  function releaseSprites(present: ReadonlyMap<number, RenderAgent>): void {
    for (const [id, sprite] of sprites) {
      if (present.has(id)) continue;
      sprite.body.visible = false;
      sprite.emote.visible = false;
      sprite.foam.visible = false;
      sprites.delete(id);
      freeSprites.push(sprite);
    }
  }

  function outfitOf(agent: RenderAgent, kind: Exclude<RenderAgent['kind'], PetKind>) {
    if (kind === 'owner') return textures.owner[agent.gender];
    if (kind === 'customer') {
      const outfits = textures.customers[agent.gender];
      return outfits[agent.id % outfits.length] ?? textures.owner[agent.gender];
    }
    return textures.staff[kind][agent.gender];
  }

  /** A pet being groomed lies on its table, so it is drawn on the table top. */
  function petLift(agent: RenderAgent): number {
    if (!isPet(agent.kind)) return 0;
    const tile = Math.round(agent.y) * (world?.width ?? 0) + Math.round(agent.x);
    return world?.tiles[tile] === 'TABLE' ? GROOMING_TABLE_HEIGHT : 0;
  }

  function bodyTexture(agent: RenderAgent) {
    if (isPet(agent.kind)) return textures.pets[agent.kind];
    const outfit = outfitOf(agent, agent.kind);
    const { view } = FACING_VIEW[agent.facing];
    return view === 'back' ? outfit.back : outfit.front[agent.emote];
  }

  function showShelfStock(): void {
    for (const { productId, units, capacity } of shelfStock) {
      const packsShown = goodsShown(units, capacity, GOODS_SLOTS);
      scenery.goods.get(productId)?.forEach((pack, index) => (pack.visible = index < packsShown));
      const label = scenery.stockLabels.get(productId);
      if (label) setStockLabel(label, units, capacity);
    }
  }

  function createLabel(): Text {
    const label = new Text({ text: '', style: INCOME_STYLE, resolution: sharpResolution });
    label.anchor.set(0.5, 1);
    floatLayer.addChild(label);
    return label;
  }

  function animateFloatingTexts(now: number): void {
    for (let index = floating.length - 1; index >= 0; index--) {
      const item = floating[index];
      if (!item) continue;
      const progress = (now - item.startedAt) / FLOATING_TEXT.durationMs;
      if (progress >= 1) {
        item.label.visible = false;
        freeLabels.push(item.label);
        floating.splice(index, 1);
        continue;
      }
      item.label.position.set(item.x, item.y - FLOATING_TEXT.risePx * progress);
      item.label.alpha = 1 - progress * progress;
    }
  }

  function draw(): void {
    animateFloatingTexts(performance.now());
    const sample = playback.sample(performance.now());
    if (!sample) return;
    const { from: before, to: after, alpha } = sample;
    shown = after;
    // The hovered customer walked out of the shop: drop the tooltip.
    if (hoveredId !== null && !after.agents.has(hoveredId)) clearHover();
    const time = performance.now() / 1000;

    releaseSprites(after.agents);
    for (const agent of after.agents.values()) {
      const { body, emote, foam } = spriteFor(agent.id);
      const from = before.agents.get(agent.id) ?? agent;
      const spread = agent.kind === 'owner' ? 0 : spreadOffset(agent.id);
      const gridX = lerp(from.x, agent.x, alpha) + spread;
      const gridY = lerp(from.y, agent.y, alpha) - spread;
      const { x, y } = tileCentre(gridX, gridY);
      const walking = from.x !== agent.x || from.y !== agent.y;
      // One step per half tile walked, so the feet keep pace with the distance covered.
      const bob = walking ? Math.abs(Math.sin((gridX + gridY) * Math.PI * 2)) * STEP_HEIGHT : 0;
      const breathe = agent.state === 'WORKING' ? 1 + Math.sin(time * 10) * 0.03 : 1;
      const { mirrored } = FACING_VIEW[agent.facing];

      body.texture = bodyTexture(agent);
      body.position.set(x, y - bob - petLift(agent));
      body.scale.set(mirrored ? -1 : 1, breathe);
      // People are sorted with walls and shelves by their position on the grid.
      body.zIndex = depthOf(gridX + 0.5, gridY + 0.5) + 0.01;
      foam.visible = isPet(agent.kind) && agent.state === 'WORKING';
      if (foam.visible) {
        foam.position.set(x, y - petLift(agent) - FOAM_ABOVE_PET);
        foam.zIndex = body.zIndex + 0.002;
        animateFoam(foam, time);
      }
      emote.visible = agent.emote !== 'none';
      if (agent.emote !== 'none') {
        emote.texture = textures.emote[agent.emote];
        emote.position.set(x, y - EMOTE_HEIGHT);
        emote.zIndex = body.zIndex + 0.001;
      }
    }
  }

  /** Depth of a wall, counter or shelf body (a shelf body sits inside its shelf container). */
  const depthOfObject = (shape: Graphics | Sprite) =>
    shape.parent && shape.parent !== sortedLayer ? shape.parent.zIndex : shape.zIndex;

  /** Whether a wall, shelf or counter drawn in front of `depth` covers this point. */
  function hiddenByObject(point: { x: number; y: number }, depth: number): boolean {
    return scenery.occluders.some(
      (shape) =>
        shape.visible &&
        depthOfObject(shape) > depth &&
        shape.containsPoint(shape.toLocal(point, camera)),
    );
  }

  /** The front-most person under the cursor who is not hidden behind furniture. */
  function agentAt(screenX: number, screenY: number): number | null {
    if (!shown) return null;
    const local = camera.toLocal({ x: screenX, y: screenY });
    let front: { id: number; depth: number } | null = null;
    for (const [id, sprite] of sprites) {
      const distance = Math.hypot(
        sprite.body.x - local.x,
        sprite.body.y - BODY_CENTRE_OFFSET - local.y,
      );
      const depth = sprite.body.zIndex;
      // Pets have no tooltip; their owner, right beside them, should get the hover.
      const kind = shown.agents.get(id)?.kind;
      if (kind && isPet(kind)) continue;
      if (distance > HOVER_RADIUS || (front && depth <= front.depth)) continue;
      if (hiddenByObject(local, depth)) continue;
      front = { id, depth };
    }
    return front?.id ?? null;
  }

  function drawMarks(): void {
    markLayer.clear();
    if (!layoutEdit || !world) return;
    const { width } = world;
    const mark = (tile: number) => diamond(tile % width, Math.floor(tile / width));
    if (layoutEdit.selectedTile !== null) {
      markLayer.poly(mark(layoutEdit.selectedTile)).fill({ color: MARK_COLOR, alpha: 0.35 });
    }
    if (pointedTile >= 0) markLayer.poly(mark(pointedTile)).stroke({ color: MARK_COLOR, width: 2 });
  }

  /** The tile under the pointer: a shelf when its block is hit (it stands taller than its
   *  tile), otherwise the ground tile. */
  function tileUnder(event: FederatedPointerEvent): number {
    if (!world) return -1;
    const hit = scenery.shelfBodies
      .filter(({ body }) => body.containsPoint(body.toLocal(event.global)))
      .sort((a, b) => depthOfObject(b.body) - depthOfObject(a.body))[0];
    return hit?.tile ?? tileAt(world, camera.toLocal(event.global));
  }

  const clearHover = () => {
    if (hoveredId === null) return;
    hoveredId = null;
    hoverListener(null, 0, 0);
  };

  app.stage.on('pointerdown', (event: FederatedPointerEvent) => {
    dragFrom = {
      x: event.global.x - camera.x,
      y: event.global.y - camera.y,
      pressX: event.global.x,
      pressY: event.global.y,
    };
  });
  app.stage.on('pointerup', (event: FederatedPointerEvent) => {
    const clicked =
      dragFrom !== null &&
      Math.hypot(event.global.x - dragFrom.pressX, event.global.y - dragFrom.pressY) <=
        DRAG_THRESHOLD;
    dragFrom = null;
    if (!clicked || !layoutEdit) return;
    const tile = tileUnder(event);
    if (tile >= 0) tileClickListener(tile);
  });
  app.stage.on('pointerupoutside', () => (dragFrom = null));
  app.stage.on('pointermove', (event: FederatedPointerEvent) => {
    const travelled = dragFrom
      ? Math.hypot(event.global.x - dragFrom.pressX, event.global.y - dragFrom.pressY)
      : 0;
    if (dragFrom && (cameraMoved || travelled > DRAG_THRESHOLD)) {
      camera.position.set(event.global.x - dragFrom.x, event.global.y - dragFrom.y);
      cameraMoved = true;
      clampCamera();
    }
    if (layoutEdit) {
      const tile = tileUnder(event);
      if (tile !== pointedTile) {
        pointedTile = tile;
        drawMarks();
      }
    }
    const id = agentAt(event.global.x, event.global.y);
    if (id === null && hoveredId === null) return;
    hoveredId = id;
    hoverListener(id, event.clientX, event.clientY);
  });
  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const rect = app.canvas.getBoundingClientRect();
    const pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const before = camera.toLocal(pointer);
    const scale = Math.min(
      ZOOM_LIMITS.max,
      Math.max(ZOOM_LIMITS.min, camera.scale.x * Math.exp(-event.deltaY * 0.0015)),
    );
    camera.scale.set(scale);
    camera.x = pointer.x - before.x * scale;
    camera.y = pointer.y - before.y * scale;
    cameraMoved = true;
    clampCamera();
  };
  app.canvas.addEventListener('wheel', onWheel, { passive: false });
  app.canvas.addEventListener('pointerleave', clearHover);
  // The canvas resizes a frame after the window does: frame the shop again for the new size.
  app.renderer.on('resize', refitOrClamp);
  app.ticker.add(draw);

  return {
    setWorld(next) {
      // A shelf move keeps the same walls: leave the player's pan and zoom alone then.
      const reframe =
        !world || !sameBounds(boundsOf(world, builtTiles(world)), boundsOf(next, builtTiles(next)));
      world = next;
      // Not cached as a texture: as vector geometry the ground stays sharp at every zoom.
      for (const child of groundLayer.removeChildren()) child.destroy();
      groundLayer.addChild(drawGround(next));
      for (const object of scenery.objects) object.destroy({ children: true });
      scenery = createScenery(next, textures.products, sharpResolution);
      sortedLayer.addChild(...scenery.objects);
      showShelfStock();
      drawMarks();
      if (reframe) fitCamera();
      else refitOrClamp();
    },
    setInsets(next) {
      insets = next;
      if (!cameraMoved) fitCamera();
    },
    setShelfStock(stock) {
      shelfStock = stock;
      showShelfStock();
    },
    pushFrame(buffer) {
      const { tick, agents } = decodeRenderFrame(buffer);
      playback.push(
        { tick, agents: new Map(agents.map((agent) => [agent.id, agent])) },
        performance.now(),
      );
    },
    async productIcons() {
      const entries = await Promise.all(
        Object.entries(textures.products).map(
          async ([productId, texture]) =>
            [productId, await app.renderer.extract.base64(texture)] as const,
        ),
      );
      return Object.fromEntries(entries) as Record<ProductId, string>;
    },
    showFloatingText(agentId, text) {
      const sprite = sprites.get(agentId);
      if (!sprite) return;
      const label = freeLabels.pop() ?? createLabel();
      label.text = text;
      label.alpha = 1;
      label.visible = true;
      const { x } = sprite.body.position;
      const rising = floating.map((item) => ({ x: item.x, y: item.label.y }));
      const y = floatingTextStart(rising, { x, y: sprite.body.y - FLOATING_TEXT.startAbove });
      // Placed at once: the next text may stack on it before the next frame is drawn.
      label.position.set(x, y);
      floating.push({ label, startedAt: performance.now(), x, y });
    },
    onHover(listener) {
      hoverListener = listener;
    },
    setLayoutEdit(edit) {
      layoutEdit = edit;
      if (!edit) pointedTile = -1;
      drawMarks();
    },
    onTileClick(listener) {
      tileClickListener = listener;
    },
    destroy() {
      app.canvas.removeEventListener('wheel', onWheel);
      app.canvas.removeEventListener('pointerleave', clearHover);
      app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
    },
  };
}
