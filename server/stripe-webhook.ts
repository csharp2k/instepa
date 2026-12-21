// Stripe Connect + Billing webhook — STUB. TODO(account): Stripe account,
// Connect onboarding for hosts, STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET.
// Handles: membership subscription lifecycle ($14.99/mo, $119.99/yr),
// series-fee payments (first class free -> charge before session 2),
// refunds (full before session 2, pro-rata after, host no-show credit),
// host payouts. NOTE: app-store billing rules for membership must be
// checked before launch (digital subscription; may need web signup / IAP).
export async function handleStripeWebhook(_rawBody: string, _signature: string): Promise<{ ok: true }> {
  // TODO: verify signature, switch on event.type, update host_memberships /
  // enrollments.payment_status / payments idempotently by Stripe event id.
  throw new Error('TODO: Stripe account/keys not configured yet');
}
