// Swipe-right-as-Back gesture rules (pure, unit-tested).
// The gesture only claims clearly horizontal rightward drags, so vertical
// scrolling (waterfall feed, lists) and taps (tabs, cards) are untouched.
// Starting near the left edge lowers the claim threshold, like the
// platform edge-swipe-back people already know from iOS/Android.

export interface SwipeState {
  /** Horizontal distance travelled since touch start (px, + = right). */
  dx: number;
  /** Vertical distance travelled since touch start (px). */
  dy: number;
  /** Horizontal velocity at release (px/ms, + = right). */
  vx?: number;
  /** X coordinate where the touch started (px from left edge). */
  x0?: number;
}

export const SWIPE_BACK_EDGE_WIDTH = 36;
export const SWIPE_BACK_CLAIM_DX = 24;
export const SWIPE_BACK_EDGE_CLAIM_DX = 14;
export const SWIPE_BACK_TRIGGER_DX = 72;
export const SWIPE_BACK_FLICK_DX = 40;
export const SWIPE_BACK_FLICK_VX = 0.5;

/** Should the back gesture take over this drag from the scroll view? */
export function shouldClaimSwipeBack({ dx, dy, x0 = Infinity }: SwipeState): boolean {
  const claimDx = x0 <= SWIPE_BACK_EDGE_WIDTH ? SWIPE_BACK_EDGE_CLAIM_DX : SWIPE_BACK_CLAIM_DX;
  return dx >= claimDx && dx > Math.abs(dy) * 1.8;
}

/** On release, was this drag enough to count as Back? */
export function isSwipeBack({ dx, dy, vx = 0 }: SwipeState): boolean {
  if (dx <= Math.abs(dy) * 1.5) return false; // mostly vertical: it was a scroll
  return dx >= SWIPE_BACK_TRIGGER_DX || (dx >= SWIPE_BACK_FLICK_DX && vx >= SWIPE_BACK_FLICK_VX);
}
