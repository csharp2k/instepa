import { createHmac } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { issueClassroomToken } from '../server/livekit-token';
import { Store } from '../server/store';
import { handleStripeEvent, verifyStripeSignature } from '../server/stripe-webhook';

describe('LiveKit token gating', () => {
  const store = new Store();
  const decode = (jwt: string) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
  it('joined attendee gets token with publish grants, no admin', () => {
    const r = issueClassroomToken(store, { userId: 'me', activityId: 'med' }, {});
    expect(r.role).toBe('attendee');
    const claims = decode(r.token);
    expect(claims.video.roomJoin).toBe(true);
    expect(claims.video.roomAdmin).toBe(false);
    expect(claims.video.canPublishData).toBe(true);
  });
  it('host gets roomAdmin + screen share', () => {
    const r = issueClassroomToken(store, { userId: 'me', activityId: 'pages' }, {});
    expect(r.role).toBe('host');
    expect(decode(r.token).video.roomAdmin).toBe(true);
    expect(decode(r.token).video.canPublishSources).toContain('screen_share');
  });
  it('non-joined user is rejected (403)', () => {
    expect(() => issueClassroomToken(store, { userId: 'stranger', activityId: 'med' }, {}))
      .toThrow(/Join this activity first/);
  });
  it('host-disabled AV removes publish sources but keeps data', () => {
    store.roomControls.set('med', { attendeeAvAllowed: false });
    const r = issueClassroomToken(store, { userId: 'me', activityId: 'med' }, {});
    const v = decode(r.token).video;
    expect(v.canPublish).toBe(false); expect(v.canPublishData).toBe(true);
  });
});

describe('Stripe webhook state machine', () => {
  it('signature verification', () => {
    const body = '{"id":"evt_1"}'; const secret = 'whsec_test';
    const t = Math.floor(Date.now() / 1000);
    const sig = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
    expect(verifyStripeSignature(body, `t=${t},v1=${sig}`, secret)).toBe(true);
    expect(verifyStripeSignature(body, `t=${t},v1=deadbeef`, secret)).toBe(false);
  });
  it('payment -> paid, idempotent; subscription -> membership', () => {
    const store = new Store();
    store.enrollments.push({ activityId: 'cook', userId: 'me', status: 'joined', paymentStatus: 'trial_first_free' });
    const evt = { id: 'evt_9', type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_1', amount: 1999, metadata: { activityId: 'cook', userId: 'me' } } } };
    expect(handleStripeEvent(store, evt).action).toBe('enrollment-paid');
    expect(store.enrollment('cook', 'me')?.paymentStatus).toBe('paid');
    expect(handleStripeEvent(store, evt).duplicate).toBe(true);
    handleStripeEvent(store, { id: 'evt_10', type: 'customer.subscription.deleted',
      data: { object: { metadata: { userId: 'me' } } } });
    expect(store.users.get('me')?.membership).toBe('free');
  });
});

describe('local API', () => {
  let base = ''; let server: ReturnType<typeof createApp>;
  beforeAll(async () => {
    server = createApp(new Store());
    await new Promise<void>(r => server.listen(0, r));
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());
  const call = async (path: string, init?: RequestInit, user = 'me') => {
    const res = await fetch(`${base}${path}`, { ...init, headers: { 'content-type': 'application/json', 'x-user-id': user } });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };

  it('health + activities', async () => {
    expect((await call('/health')).body.ok).toBe(true);
    expect((await call('/activities')).body.activities.length).toBeGreaterThan(5);
  });
  it('discussion open pre-join; room gated until joined', async () => {
    const post = await call('/series/yoga/discussion', { method: 'POST', body: JSON.stringify({ text: 'hi' }) }, 'newcomer');
    expect(post.status).toBe(201);
    const denied = await call('/series/yoga/room/messages', { method: 'POST', body: JSON.stringify({ text: 'hi' }) }, 'newcomer');
    expect(denied.status).toBe(403);
    await call('/enrollments', { method: 'POST', body: JSON.stringify({ activityId: 'yoga' }) }, 'newcomer');
    const ok = await call('/series/yoga/room/messages', { method: 'POST', body: JSON.stringify({ text: 'hi' }) }, 'newcomer');
    expect(ok.status).toBe(201);
  });
  it('exit refunds pro-rata/full and retains badge days', async () => {
    const r = await call('/enrollments/exit', { method: 'POST', body: JSON.stringify({ activityId: 'med' }) });
    expect(r.body.badgeRetained).toBe(true);
    expect(r.body.checkinDays).toHaveLength(11);
    expect(r.body.refund).toBeGreaterThan(0); expect(r.body.refund).toBeLessThan(14.99);
  });
  it('paid series creation requires paid membership', async () => {
    const denied = await call('/series', { method: 'POST', body: JSON.stringify({ title: 'X', price: 9.99 }) }, 'freeloader');
    expect(denied.status).toBe(403);
    const ok = await call('/series', { method: 'POST', body: JSON.stringify({ title: 'Free walk', price: 0 }) }, 'freeloader');
    expect(ok.status).toBe(201); expect(ok.body.sessions).toHaveLength(7);
  });
  it('badge.png serves square/story PNG; attendee-av is host-only', async () => {
    const png = await fetch(`${base}/series/med/badge.png?format=square`, { headers: { 'x-user-id': 'me' } });
    expect(png.headers.get('content-type')).toContain('image/png');
    const buf = Buffer.from(await png.arrayBuffer());
    expect(buf.subarray(1, 4).toString()).toBe('PNG');
    expect(buf.readUInt32BE(16)).toBe(1080); expect(buf.readUInt32BE(20)).toBe(1080);
    const story = await fetch(`${base}/badge.png?activityId=med&format=story`, { headers: { 'x-user-id': 'me' } });
    const sbuf = Buffer.from(await story.arrayBuffer());
    expect(sbuf.readUInt32BE(20)).toBe(1920);
    const denied = await call('/livekit/attendee-av', { method: 'POST', body: JSON.stringify({ activityId: 'med', attendeeAvAllowed: false }) });
    expect(denied.status).toBe(403); // 'me' is attendee in med, not host
    const ok = await call('/livekit/attendee-av', { method: 'POST', body: JSON.stringify({ activityId: 'pages', attendeeAvAllowed: false }) });
    expect(ok.body.attendeeAvAllowed).toBe(false);
    const tok = await call('/livekit/token', { method: 'POST', body: JSON.stringify({ activityId: 'pages' }) });
    expect(tok.body.role).toBe('host'); expect(tok.body.url).toBeTruthy(); expect(tok.body.room).toContain('instepa-pages');
  });
  it('check-in records per-day progress', async () => {
    const r = await call('/checkins', { method: 'POST', body: JSON.stringify({ activityId: 'jog', day: 7 }) });
    expect(r.body.progress.earnedCount).toBe(7);
    expect(r.body.progress.headline).toBe('Wow, I achieved 7 of 7!');
  });
});
