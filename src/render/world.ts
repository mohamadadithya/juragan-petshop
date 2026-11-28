import { Application, Container, Graphics, Sprite, type FederatedPointerEvent } from 'pixi.js';
import type { ProductId, RenderAgent, TileKind } from '../sim';
import { decodeRenderFrame, type WorldView } from '../worker/protocol';
import { createAgentTextures, TILE_SIZE, type AgentTextures } from './textures';

// The world on a canvas (PLAN section 7): static tilemap cached as one texture, agents as
// pooled sprites, positions interpolated between the two latest RENDER_FRAMEs.

const BACKGROUND = 0xfbf6ee;
const TILE_COLORS: Record<TileKind, number | null> = {
  VOID: null,
  FLOOR: 0xf1e6d2,
  WALL: 0x8b6f4e,
  DOOR: 0x9fd3cc,
  SHELF: 0x6f5a40,
  COUNTER: 0x5b4a36,
  CASHIER: 0xe9dcc4,
  QUEUE: 0xe8d7b9,
};
const SHELF_COLORS: Record<ProductId, number> = {
  'cat-dry-food-1kg': 0xd9822b,
  'cat-litter-10l': 0x7aa6c2,
  'pet-snack': 0xc65d7b,
  'dog-dry-food-1kg': 0xa0703d,
  'pet-toy': 0x6aa84f,
};
const MAX_RESOLUTION = 2;
const ZOOM_LIMITS = { min: 0.5, max: 3 };
const HOVER_RADIUS = TILE_SIZE * 0.45;
const WALKING_STATES: ReadonlySet<RenderAgent['state']> = new Set([
  'ENTERING',
  'LEAVING',
  'LEAVING_EMPTY_HANDED',
  'LEAVING_ANGRY',
]);
const FACING_ROTATION: Record<RenderAgent['facing'], number> = {
  down: 0,
  left: Math.PI / 2,
  up: Math.PI,
  right: -Math.PI / 2,
};

interface Frame {
  receivedAt: number;
  agents: Map<number, RenderAgent>;
}

interface AgentSprite {
  body: Sprite;
  emote: Sprite;
}

export type HoverListener = (agentId: number | null, clientX: number, clientY: number) => void;

export interface WorldRenderer {
  setWorld(world: WorldView): void;
  pushFrame(buffer: ArrayBuffer): void;
  onHover(listener: HoverListener): void;
  destroy(): void;
}

function drawTilemap(world: WorldView): Graphics {
  const tilemap = new Graphics();
  world.tiles.forEach((kind, index) => {
    const color = TILE_COLORS[kind];
    if (color === null) return;
    const x = (index % world.width) * TILE_SIZE;
    const y = Math.floor(index / world.width) * TILE_SIZE;
    tilemap.rect(x, y, TILE_SIZE, TILE_SIZE).fill(color);
  });
  for (const shelf of world.shelves) {
    const x = (shelf.tile % world.width) * TILE_SIZE;
    const y = Math.floor(shelf.tile / world.width) * TILE_SIZE;
    tilemap
      .roundRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8, 4)
      .fill(SHELF_COLORS[shelf.productId]);
  }
  return tilemap;
}

/** Bounding box (in pixels) of every tile that is not void: the part worth looking at. */
function contentBounds(world: WorldView) {
  const used = world.tiles.flatMap((kind, index) => (kind === 'VOID' ? [] : [index]));
  const xs = used.map((index) => index % world.width);
  const ys = used.map((index) => Math.floor(index / world.width));
  return {
    x: Math.min(...xs) * TILE_SIZE,
    y: Math.min(...ys) * TILE_SIZE,
    width: (Math.max(...xs) - Math.min(...xs) + 1) * TILE_SIZE,
    height: (Math.max(...ys) - Math.min(...ys) + 1) * TILE_SIZE,
  };
}

/** Small fixed offset per agent so people on the same tile do not hide each other. */
const spreadOffset = (id: number) => (((id * 2654435761) >>> 0) % 9) - 4;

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
  const tilemapLayer = new Container();
  const agentLayer = new Container();
  camera.addChild(tilemapLayer, agentLayer);
  app.stage.addChild(camera);
  app.stage.eventMode = 'static';
  app.stage.hitArea = app.screen;

  const textures: AgentTextures = createAgentTextures(app.renderer);
  // PLAN section 7: one sprite pair per agent in the shop; pairs of agents who left are
  // hidden and reused, so the scene never grows with the number of customers ever seen.
  const sprites = new Map<number, AgentSprite>();
  const freeSprites: AgentSprite[] = [];
  let world: WorldView | null = null;
  let previous: Frame | null = null;
  let latest: Frame | null = null;
  let hoverListener: HoverListener = () => {};
  let hoveredId: number | null = null;
  let dragFrom: { x: number; y: number } | null = null;

  function clampCamera(): void {
    if (!world) return;
    const bounds = contentBounds(world);
    const scale = camera.scale.x;
    const margin = TILE_SIZE * 2 * scale;
    const minX = app.screen.width - (bounds.x + bounds.width) * scale - margin;
    const maxX = -bounds.x * scale + margin;
    const minY = app.screen.height - (bounds.y + bounds.height) * scale - margin;
    const maxY = -bounds.y * scale + margin;
    camera.x = minX > maxX ? (minX + maxX) / 2 : Math.min(maxX, Math.max(minX, camera.x));
    camera.y = minY > maxY ? (minY + maxY) / 2 : Math.min(maxY, Math.max(minY, camera.y));
  }

  function fitCamera(): void {
    if (!world) return;
    const bounds = contentBounds(world);
    const scale = Math.min(
      ZOOM_LIMITS.max,
      (app.screen.width * 0.9) / bounds.width,
      (app.screen.height * 0.9) / bounds.height,
    );
    camera.scale.set(scale);
    camera.x = (app.screen.width - bounds.width * scale) / 2 - bounds.x * scale;
    camera.y = (app.screen.height - bounds.height * scale) / 2 - bounds.y * scale;
  }

  function createSprite(): AgentSprite {
    const body = new Sprite();
    body.anchor.set(0.5);
    const emote = new Sprite(textures.emote.happy);
    emote.anchor.set(0.5, 1);
    agentLayer.addChild(body, emote);
    return { body, emote };
  }

  function spriteFor(agent: RenderAgent): AgentSprite {
    const existing = sprites.get(agent.id);
    if (existing) return existing;
    const sprite = freeSprites.pop() ?? createSprite();
    sprite.body.texture = textures.body[agent.kind];
    sprite.body.visible = true;
    sprites.set(agent.id, sprite);
    return sprite;
  }

  function releaseSprites(present: ReadonlyMap<number, RenderAgent>): void {
    for (const [id, sprite] of sprites) {
      if (present.has(id)) continue;
      sprite.body.visible = false;
      sprite.emote.visible = false;
      sprites.delete(id);
      freeSprites.push(sprite);
    }
  }

  function positionOf(agent: RenderAgent, alpha: number): { x: number; y: number } {
    const from = previous?.agents.get(agent.id) ?? agent;
    const offset = agent.kind === 'owner' ? 0 : spreadOffset(agent.id);
    return {
      x: (lerp(from.x, agent.x, alpha) + 0.5) * TILE_SIZE + offset,
      y: (lerp(from.y, agent.y, alpha) + 0.5) * TILE_SIZE + offset,
    };
  }

  function draw(): void {
    if (!latest) return;
    const interval = previous ? latest.receivedAt - previous.receivedAt : 1;
    const alpha = Math.min(1, Math.max(0, (performance.now() - latest.receivedAt) / interval));
    const time = performance.now() / 1000;

    releaseSprites(latest.agents);
    for (const agent of latest.agents.values()) {
      const { body, emote } = spriteFor(agent);
      emote.visible = agent.emote !== 'none';
      const { x, y } = positionOf(agent, alpha);
      const bob = WALKING_STATES.has(agent.state) ? Math.sin(time * 14 + agent.id) * 1.5 : 0;
      body.position.set(x, y + bob);
      body.rotation = FACING_ROTATION[agent.facing];
      body.scale.set(agent.state === 'WORKING' ? 1 + Math.sin(time * 10) * 0.05 : 1);
      if (agent.emote !== 'none') {
        emote.texture = textures.emote[agent.emote];
        emote.position.set(x, y - TILE_SIZE * 0.35);
      }
    }
  }

  function agentAt(screenX: number, screenY: number): number | null {
    if (!latest) return null;
    const local = camera.toLocal({ x: screenX, y: screenY });
    let closest: { id: number; distance: number } | null = null;
    for (const [id, sprite] of sprites) {
      const distance = Math.hypot(sprite.body.x - local.x, sprite.body.y - local.y);
      if (distance <= HOVER_RADIUS && (!closest || distance < closest.distance)) {
        closest = { id, distance };
      }
    }
    return closest?.id ?? null;
  }

  app.stage.on('pointerdown', (event: FederatedPointerEvent) => {
    dragFrom = { x: event.global.x - camera.x, y: event.global.y - camera.y };
  });
  app.stage.on('pointerup', () => (dragFrom = null));
  app.stage.on('pointerupoutside', () => (dragFrom = null));
  app.stage.on('pointermove', (event: FederatedPointerEvent) => {
    if (dragFrom) {
      camera.position.set(event.global.x - dragFrom.x, event.global.y - dragFrom.y);
      clampCamera();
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
    clampCamera();
  };
  const clearHover = () => {
    if (hoveredId === null) return;
    hoveredId = null;
    hoverListener(null, 0, 0);
  };
  app.canvas.addEventListener('wheel', onWheel, { passive: false });
  app.canvas.addEventListener('pointerleave', clearHover);
  app.renderer.on('resize', clampCamera);
  app.ticker.add(draw);

  return {
    setWorld(next) {
      world = next;
      for (const child of tilemapLayer.removeChildren()) child.destroy();
      tilemapLayer.cacheAsTexture(false);
      tilemapLayer.addChild(drawTilemap(next));
      tilemapLayer.cacheAsTexture(true);
      fitCamera();
    },
    pushFrame(buffer) {
      const { agents } = decodeRenderFrame(buffer);
      previous = latest;
      latest = {
        receivedAt: performance.now(),
        agents: new Map(agents.map((agent) => [agent.id, agent])),
      };
      // The hovered customer walked out of the shop: drop the tooltip.
      if (hoveredId !== null && !latest.agents.has(hoveredId)) clearHover();
    },
    onHover(listener) {
      hoverListener = listener;
    },
    destroy() {
      app.canvas.removeEventListener('wheel', onWheel);
      app.canvas.removeEventListener('pointerleave', clearHover);
      tilemapLayer.cacheAsTexture(false);
      app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
    },
  };
}
