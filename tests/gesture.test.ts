import { describe, expect, it } from 'vitest';
import { SWIPE_BACK_PAN_CONFIG, SwipeBackTracker, isSwipeBack, shouldClaimSwipeBack, shouldConsumeSystemBack } from '../src/domain/gesture';

describe('swipe-right-as-back detection', () => {
  it('triggers on a clear rightward swipe anywhere', () => {
    expect(isSwipeBack({ dx: 90, dy: 10, x0: 200 })).toBe(true);
    expect(isSwipeBack({ dx: 56, dy: 0, x0: 200 })).toBe(true);
    expect(isSwipeBack({ dx: 55, dy: 0, x0: 200 })).toBe(false);
  });

  it('triggers sooner from the left edge', () => {
    expect(isSwipeBack({ dx: 40, dy: 4, x0: 10 })).toBe(true);
    expect(isSwipeBack({ dx: 40, dy: 4, x0: 200 })).toBe(false);
  });

  it('triggers on a short fast flick right', () => {
    expect(isSwipeBack({ dx: 40, dy: 6, vx: 0.8, x0: 200 })).toBe(true);
    expect(isSwipeBack({ dx: 40, dy: 6, vx: 0.1, x0: 200 })).toBe(false);
    expect(isSwipeBack({ dx: 34, dy: 4, vx: 0.6, x0: 200 })).toBe(true);
  });

  it('never triggers on taps, vertical scrolls, or leftward drags', () => {
    expect(isSwipeBack({ dx: 2, dy: 1, x0: 200 })).toBe(false); // badge arrow tap
    expect(isSwipeBack({ dx: 10, dy: 160, x0: 200 })).toBe(false); // waterfall scroll
    expect(isSwipeBack({ dx: 80, dy: 90, x0: 200 })).toBe(false); // diagonal scroll
    expect(isSwipeBack({ dx: -90, dy: 4, x0: 200 })).toBe(false); // swipe left
  });
});

describe('SwipeBackTracker (root touch observation)', () => {
  const pt = (x: number, y: number, t: number, id = 1) => ({ id, x, y, t });

  it('fires once, mid-gesture, when the swipe crosses the threshold', () => {
    const tr = new SwipeBackTracker();
    tr.touchStart([pt(200, 400, 0)]);
    expect(tr.touchMove(pt(230, 402, 100))).toBe(false);
    expect(tr.touchMove(pt(275, 405, 200))).toBe(true); // dx=75
    expect(tr.touchMove(pt(320, 405, 250))).toBe(false); // already fired
    tr.touchEnd();
  });

  it('fires for an edge swipe over a ScrollView', () => {
    const tr = new SwipeBackTracker();
    tr.touchStart([pt(12, 400, 0)]);
    expect(tr.touchMove(pt(60, 408, 150))).toBe(true); // dx=48 from edge
    tr.touchEnd();
  });

  it('does not fire for vertical scrolling or taps, and resets', () => {
    const tr = new SwipeBackTracker();
    tr.touchStart([pt(200, 600, 0)]);
    expect(tr.touchMove(pt(205, 420, 200))).toBe(false);
    tr.touchEnd();
    tr.touchStart([pt(330, 400, 1000)]); // badge arrow tap
    expect(tr.touchMove(pt(332, 401, 1050))).toBe(false);
    tr.touchEnd();
    // next real swipe still works after reset
    tr.touchStart([pt(100, 400, 2000)]);
    expect(tr.touchMove(pt(180, 402, 2200))).toBe(true);
    tr.touchEnd();
  });

  it('ignores multi-touch and other touch ids', () => {
    const tr = new SwipeBackTracker();
    tr.touchStart([pt(100, 400, 0, 1), pt(200, 400, 0, 2)]);
    expect(tr.touchMove(pt(220, 400, 150, 1))).toBe(false);
    tr.touchEnd();
    tr.touchStart([pt(100, 400, 1000, 1)]);
    expect(tr.touchMove(pt(220, 400, 1150, 2))).toBe(false);
    tr.touchEnd();
  });
});

describe('native pan config + JS fallback claim', () => {
  it('pan activates only rightward, fails on vertical, no edge hitSlop', () => {
    expect(SWIPE_BACK_PAN_CONFIG.activeOffsetX).toBeGreaterThan(0); // single + = right only
    expect(SWIPE_BACK_PAN_CONFIG.failOffsetY[0]).toBeLessThan(0);
    expect(SWIPE_BACK_PAN_CONFIG.failOffsetY[1]).toBeGreaterThan(0);
    expect(SWIPE_BACK_PAN_CONFIG).not.toHaveProperty('hitSlop'); // anywhere, not edge-only
    expect(SWIPE_BACK_PAN_CONFIG.maxPointers).toBe(1);
  });

  it('fallback claims only clearly-horizontal rightward drags', () => {
    expect(shouldClaimSwipeBack({ dx: 30, dy: 5 })).toBe(true);
    expect(shouldClaimSwipeBack({ dx: 24, dy: 15 })).toBe(true);
    expect(shouldClaimSwipeBack({ dx: 10, dy: 2 })).toBe(false); // tap / press drift
    expect(shouldClaimSwipeBack({ dx: 30, dy: 40 })).toBe(false); // vertical scroll
    expect(shouldClaimSwipeBack({ dx: -40, dy: 2 })).toBe(false); // swipe left
  });
});

describe('Android system Back (edge gesture-nav / hardware)', () => {
  it('pops in-app history when present', () => {
    expect(shouldConsumeSystemBack({ historyLength: 1, onboarding: false })).toBe(true);
    expect(shouldConsumeSystemBack({ historyLength: 3, onboarding: false })).toBe(true);
  });
  it('falls through to system exit at tabs root and in onboarding', () => {
    expect(shouldConsumeSystemBack({ historyLength: 0, onboarding: false })).toBe(false);
    expect(shouldConsumeSystemBack({ historyLength: 2, onboarding: true })).toBe(false);
  });
});
