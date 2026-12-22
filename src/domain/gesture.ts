// Swipe-right-as-Back gesture rules (pure, unit-tested).
//
// Detection paths share these thresholds:
// 1. Native (standalone / dev-client): react-native-gesture-handler v3
//    usePanGesture over the WHOLE screen (no hitSlop). The previous
//    left-edge-only hitSlop failed on a real phone: the extreme edge is
//    Android's system gesture-nav zone, and swipes starting anywhere
//    else never reached the recognizer. activeOffsetX is a single
//    positive number, so the pan activates only on rightward travel;
//    failOffsetY yields to vertical ScrollView scrolling first.
// 2. JS fallback: a PanResponder that claims the responder late — only
//    once a drag is already clearly horizontal (shouldClaimSwipeBack) —
//    so taps, vertical scrolls, and text inputs are untouched, but a
//    horizontal drag over a ScrollView/Pressable still earns Back even
//    if the native recognizer never fires. Raw root onTouch* observation
//    (previous fallback) loses to child responders on Android.
// A de-dupe window in App.tsx prevents both paths popping twice.
//
// Back triggers as soon as the drag crosses the threshold mid-gesture,
// rather than waiting for release (release is also checked for flicks).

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

export const SWIPE_BACK_EDGE_WIDTH = 64;
export const SWIPE_BACK_TRIGGER_DX = 56;
export const SWIPE_BACK_EDGE_TRIGGER_DX = 40;
export const SWIPE_BACK_FLICK_DX = 32;
export const SWIPE_BACK_FLICK_VX = 0.4;
/** Horizontal must dominate vertical by this ratio (scroll protection). */
export const SWIPE_BACK_DOMINANCE = 1.2;

/**
 * Native pan configuration (gesture-handler v3 usePanGesture).
 * activeOffsetX as a single positive number = activate only after
 * travelling right past it (range is (-inf, 20)); failOffsetY gives
 * vertical scrolling first claim. No hitSlop: anywhere on screen.
 */
export const SWIPE_BACK_PAN_CONFIG = {
  activeOffsetX: 20,
  failOffsetY: [-25, 25] as [number, number],
  maxPointers: 1,
};

/**
 * Has this in-progress (or finished) drag earned a Back?
 * Edge starts trigger sooner; anywhere else needs a longer, clearly
 * horizontal drag. Short taps (badge arrows, cards), vertical scrolls,
 * and leftward drags never trigger.
 */
export function isSwipeBack({ dx, dy, vx = 0, x0 = Infinity }: SwipeState): boolean {
  if (dx <= Math.abs(dy) * SWIPE_BACK_DOMINANCE) return false; // scroll / diagonal
  const triggerDx = x0 <= SWIPE_BACK_EDGE_WIDTH ? SWIPE_BACK_EDGE_TRIGGER_DX : SWIPE_BACK_TRIGGER_DX;
  if (dx >= triggerDx) return true;
  return dx >= SWIPE_BACK_FLICK_DX && vx >= SWIPE_BACK_FLICK_VX;
}

/**
 * Should the JS fallback claim the responder for this drag? Only once
 * it is already clearly horizontal and rightward — claiming earlier
 * (on touch start) breaks ScrollView/Pressable children; claiming at
 * this point steals nothing a vertical scroll or tap wanted.
 */
export function shouldClaimSwipeBack({ dx, dy }: SwipeState): boolean {
  return dx >= 24 && dx > Math.abs(dy) * 1.5;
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
 * Stateful tracker fed from touch handlers. Returns true exactly once
 * per gesture, at the moment the swipe earns a Back.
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

/**
 * Android system Back (edge gesture-nav swipe, hardware button):
 * consume it (pop in-app history) only when there is somewhere to go
 * back to; at the tabs root / during onboarding return false so the
 * system default (exit/background) happens. app.json keeps
 * predictiveBackGestureEnabled=false on purpose: with predictive back
 * on, Android 13-15 stops delivering legacy back events to JS
 * BackHandler for state-based navigation like ours.
 */
export function shouldConsumeSystemBack(opts: { historyLength: number; onboarding: boolean }): boolean {
  return !opts.onboarding && opts.historyLength > 0;
}
