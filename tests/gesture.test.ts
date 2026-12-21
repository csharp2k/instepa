import { describe, expect, it } from 'vitest';
import { isSwipeBack, shouldClaimSwipeBack } from '../src/domain/gesture';

describe('swipe-right-as-back gesture', () => {
  it('claims a clear horizontal rightward drag', () => {
    expect(shouldClaimSwipeBack({ dx: 40, dy: 5, x0: 200 })).toBe(true);
  });

  it('claims earlier from the left edge', () => {
    expect(shouldClaimSwipeBack({ dx: 16, dy: 2, x0: 8 })).toBe(true);
    expect(shouldClaimSwipeBack({ dx: 16, dy: 2, x0: 200 })).toBe(false);
  });

  it('never claims vertical scrolling or taps', () => {
    expect(shouldClaimSwipeBack({ dx: 10, dy: 120, x0: 200 })).toBe(false);
    expect(shouldClaimSwipeBack({ dx: 30, dy: 40, x0: 200 })).toBe(false);
    expect(shouldClaimSwipeBack({ dx: 2, dy: 1, x0: 200 })).toBe(false);
    expect(shouldClaimSwipeBack({ dx: -60, dy: 4, x0: 200 })).toBe(false); // swipe left
  });

  it('triggers Back on a long enough rightward swipe', () => {
    expect(isSwipeBack({ dx: 90, dy: 10 })).toBe(true);
    expect(isSwipeBack({ dx: 72, dy: 0 })).toBe(true);
  });

  it('triggers Back on a short fast flick right', () => {
    expect(isSwipeBack({ dx: 45, dy: 6, vx: 0.8 })).toBe(true);
    expect(isSwipeBack({ dx: 45, dy: 6, vx: 0.1 })).toBe(false);
  });

  it('does not trigger on short, vertical, or leftward drags', () => {
    expect(isSwipeBack({ dx: 30, dy: 4 })).toBe(false);
    expect(isSwipeBack({ dx: 90, dy: 100 })).toBe(false);
    expect(isSwipeBack({ dx: -90, dy: 4 })).toBe(false);
  });
});
