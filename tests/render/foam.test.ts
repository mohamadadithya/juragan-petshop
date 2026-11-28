import { expect, it } from 'vitest';
import { bubbleAt, FOAM_BUBBLES } from '@/render/foam';

it('moves each bubble up, growing, and fades it out before it starts over', () => {
  const steps = Array.from({ length: 16 }, (_, step) => bubbleAt(0, step * 0.1));
  const rising = steps.slice(0, 15);
  for (let index = 1; index < rising.length; index++) {
    expect(rising[index]?.y).toBeLessThan(rising[index - 1]?.y ?? 0);
    expect(rising[index]?.scale).toBeGreaterThan(rising[index - 1]?.scale ?? 0);
  }
  expect(bubbleAt(0, 0)).toMatchObject({ y: -0, alpha: 1 });
  expect(bubbleAt(0, 1.59).alpha).toBeLessThan(0.05);
});

it('keeps bubbles spread over their cycle, so the foam is never empty', () => {
  const visible = Array.from({ length: FOAM_BUBBLES }, (_, index) => bubbleAt(index, 0.7)).filter(
    (bubble) => bubble.alpha > 0.5,
  );
  expect(visible.length).toBeGreaterThanOrEqual(FOAM_BUBBLES - 2);
});
