import { Container, Graphics } from 'pixi.js';
import { INK } from './iso';

// Soap foam over a pet being groomed: bubbles rise from its back, sway and fade, then start over.
// The motion is a pure function of time so it can be unit-tested.

/** One radius per bubble, mixed so the foam looks uneven. */
const BUBBLE_RADII = [3.2, 4.4, 2.6, 3.8, 2.8, 4.2] as const;
export const FOAM_BUBBLES = BUBBLE_RADII.length;
const FOAM = {
  /** Seconds for one bubble to rise and vanish. */
  cycleSeconds: 1.6,
  risePx: 20,
  swayPx: 3,
  /** Bubbles start spread over the pet's back. */
  spreadPx: 9,
};

export interface Bubble {
  x: number;
  y: number;
  scale: number;
  alpha: number;
}

/** Bubble `index` at `seconds`: offset from the foam's origin, growing as it rises and fading out
 *  near the top. Bubbles are spaced evenly in their cycle so the foam never empties. */
export function bubbleAt(index: number, seconds: number): Bubble {
  const phase = (seconds / FOAM.cycleSeconds + index / FOAM_BUBBLES) % 1;
  const column = (index / (FOAM_BUBBLES - 1) - 0.5) * 2 * FOAM.spreadPx;
  return {
    x: column + Math.sin((phase + index) * Math.PI * 2) * FOAM.swayPx,
    y: -phase * FOAM.risePx,
    scale: 0.6 + phase * 0.6,
    alpha: phase < 0.7 ? 1 : (1 - phase) / 0.3,
  };
}

/** A hidden foam cloud: a few soft white bubbles. */
export function createFoam(): Container {
  const foam = new Container();
  foam.visible = false;
  for (const radius of BUBBLE_RADII) {
    const bubble = new Graphics()
      .circle(0, 0, radius)
      .fill({ color: 0xffffff, alpha: 0.9 })
      .stroke({ color: INK, width: 0.6, alpha: 0.25 })
      .circle(-radius * 0.35, -radius * 0.35, radius * 0.3)
      .fill({ color: 0xcfe9f5, alpha: 0.9 });
    foam.addChild(bubble);
  }
  return foam;
}

export function animateFoam(foam: Container, seconds: number): void {
  foam.children.forEach((bubble, index) => {
    const { x, y, scale, alpha } = bubbleAt(index, seconds);
    bubble.position.set(x, y);
    bubble.scale.set(scale);
    bubble.alpha = alpha;
  });
}
