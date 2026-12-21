// Swipe-right-as-Back gesture rules (pure, unit-tested).
//
// Two detection paths share these thresholds:
// 1. Native (standalone / dev-client builds): react-native-gesture-handler
//    Gesture.Pan restricted to the left edge (hitSlop), activating only on
//    horizontal drags and failing on vertical movement, so ScrollView
//    scrolling and taps coexist. App.tsx feeds Pan update events
//    (translation/velocity/absolute position) into isSwipeBack.
// 2. Fallback (web / Expo Go): SwipeBackTracker observes raw root-view
//    touch events non-blockingly. A de-dupe window in App.tsx prevents
//    both paths popping history twice for one physical swipe.
//
// Back triggers as soon as the drag crosses the threshold mid-gesture,
// rather than waiting for release.

export interface SwipeState {
  /** Horizontal distance travelled since touch start (px, + = right). */
  dx: number;
  /** Vertical distance travelled since touch start (px). */
  dy: number;
  /** Horizontal velocity (px/ms, + = right). */
  vx?: number;
  /** X coordinate where the touch started (px from left edge). */
  x0?: number;
}

export const SWIPE_BACK_EDGE_WIDTH = 48;
export const SWIPE_BACK_TRIGGER_DX = 64;
export const SWIPE_BACK_EDGE_TRIGGER_DX = 44;
export const SWIPE_BACK_FLICK_DX = 36;
export const SWIPE_BACK_FLICK_VX = 0.45;
/** Horizontal must dominate vertical by this ratio (scroll protection). */
export const SWIPE_BACK_DOMINANCE = 1.4;

/**
 * Has this in-progress (or finished) drag earned a Back?
 * Edge starts trigger sooner, like platform edge-swipe-back; anywhere
 * else needs a longer, clearly horizontal drag. Short taps (badge
 * arrows, cards), vertical scrolls, and leftward drags never trigger.
 */
export function isSwipeBack({ dx, dy, vx = 0, x0 = Infinity }: SwipeState): boolean {
  if (dx <= Math.abs(dy) * SWIPE_BACK_DOMINANCE) return false; // scroll / diagonal
  const triggerDx = x0 <= SWIPE_BACK_EDGE_WIDTH ? SWIPE_BACK_EDGE_TRIGGER_DX : SWIPE_BACK_TRIGGER_DX;
  if (dx >= triggerDx) return true;
  return dx >= SWIPE_BACK_FLICK_DX && vx >= SWIPE_BACK_FLICK_VX;
}

export interface TouchPoint {
  /** Touch identifier; only the first touch of a gesture is tracked. */
  id: number;
  x: number;
  y: number;
  /** Timestamp in ms. */
  t: number;
}

/**
 * Stateful tracker fed from root-view touch handlers. Returns true
 * exactly once per gesture, at the moment the swipe earns a Back.
 * Multi-touch gestures are ignored (pinch etc. never go Back).
 */
export class SwipeBackTracker {
  private start: TouchPoint | null = null;
  private fired = false;
  private multiTouch = false;

  touchStart(points: TouchPoint[]): void {
    if (points.length !== 1) {
      this.multiTouch = true;
      this.start = null;
      return;
    }
    this.start = points[0];
    this.fired = false;
    this.multiTouch = false;
  }

  /** Feed each move (and the final end point); true => go Back now. */
  touchMove(point: TouchPoint): boolean {
    if (!this.start || this.fired || this.multiTouch) return false;
    if (point.id !== this.start.id) return false;
    const dx = point.x - this.start.x;
    const dy = point.y - this.start.y;
    const dt = Math.max(point.t - this.start.t, 1);
    if (isSwipeBack({ dx, dy, vx: dx / dt, x0: this.start.x })) {
      this.fired = true;
      return true;
    }
    return false;
  }

  touchEnd(): void {
    this.start = null;
    this.fired = false;
    this.multiTouch = false;
  }
}
