import { createHmac, timingSafeEqual } from 'node:crypto';
import { exitRefund } from '../src/domain/rules';
import type { Store } from './store';

/**
 * Stripe webhook logic — real state machine, local signature check.
 * Production: set STRIPE_WEBHOOK_SECRET; Stripe signs `t=<ts>,v1=<hmac>`
 * over `${t}.${rawBody}`. Without a secret (local dev) signature check is
 * skipped ONLY when STRIPE_WEBHOOK_SECRET is unset.
 * NOTE: app-store billing rules for host membership must be checked before
 * launch (digital subscription may require IAP or web signup).
 */
export function verifyStripeSignature(rawBody: string, signature: string, secret: string, toleranceSec = 300): boolean {
  const parts = Object.fromEntries(signature.split(',').map(kv => kv.split('=')));
  if (!parts.t || !parts.v1) return false;
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > toleranceSec) return false;
  const expected = createHmac('sha256', secret).update(`${parts.t}.${rawBody}`).digest('hex');
  const a = Buffer.from(expected); const b = Buffer.from(parts.v1);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface StripeEvent { id: string; type: string; data: { object: Record<string, any> } }

export function handleStripeEvent(store: Store, event: StripeEvent): { ok: true; duplicate?: boolean; action: string } {
  if (store.processedStripeEvents.has(event.id)) return { ok: true, duplicate: true, action: 'ignored-duplicate' };
  store.processedStripeEvents.add(event.id);
  const obj = event.data.object;
  const meta = obj.metadata ?? {};
  let action = 'ignored';

  switch (event.type) {
    case 'checkout.session.completed':
    case 'payment_intent.succeeded': {
      // Series fee paid (incl. first-class-free charge before session 2).
      const e = store.enrollment(meta.activityId, meta.userId);
      if (e) { e.paymentStatus = 'paid'; e.status = 'joined'; }
      store.payments.push({ id: obj.id, userId: meta.userId, activityId: meta.activityId, amount: (obj.amount_total ?? obj.amount ?? 0) / 100, kind: 'series_fee', at: new Date().toISOString() });
      action = 'enrollment-paid';
      break;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated': {
      const u = store.users.get(meta.userId);
      if (u && (meta.plan === 'monthly' || meta.plan === 'yearly')) u.membership = meta.plan;
      action = 'membership-updated';
      break;
    }
    case 'customer.subscription.deleted': {
      const u = store.users.get(meta.userId);
      if (u) u.membership = 'free';
      action = 'membership-canceled';
      break;
    }
    case 'charge.refunded': {
      const e = store.enrollment(meta.activityId, meta.userId);
      if (e) e.paymentStatus = obj.amount_refunded >= obj.amount ? 'refunded' : 'partial_refund';
      action = 'refund-recorded';
      break;
    }
  }
  return { ok: true, action };
}

export async function handleStripeWebhook(
  store: Store, rawBody: string, signature: string, env: Record<string, string | undefined> = process.env,
): Promise<{ ok: true; action: string }> {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (secret && !verifyStripeSignature(rawBody, signature, secret))
    throw Object.assign(new Error('Invalid Stripe signature'), { status: 400 });
  return handleStripeEvent(store, JSON.parse(rawBody) as StripeEvent);
}

/** Refund owed on Exit, per domain rule; badge/check-ins are retained. */
export function refundOnExit(store: Store, activityId: string, userId: string): number {
  const a = store.activity(activityId);
  const e = store.enrollment(activityId, userId);
  if (!a || !e) return 0;
  const { refund, rule } = exitRefund({
    price: a.price, days: a.days,
    sessionsStarted: (a.currentDay ?? 1) - 1,
    paid: e.paymentStatus === 'paid',
  });
  if (refund > 0) e.paymentStatus = rule === 'full' ? 'refunded' : 'partial_refund';
  return refund;
}
