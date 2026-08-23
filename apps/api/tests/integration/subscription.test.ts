import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  auth,
  consented,
  createHarness,
  login,
  reset,
  seedFixtures,
  type SeedResult,
  type TestHarness,
} from '../helpers/app.js'

describe('subscriptions', () => {
  let harness: TestHarness
  let fixtures: SeedResult

  beforeAll(async () => {
    harness = await createHarness()
  })
  afterAll(async () => {
    await harness.close()
  })
  beforeEach(async () => {
    await reset(harness)
    fixtures = await seedFixtures()
  })

  it('publishes the plan catalogue without authentication', async () => {
    const response = await harness.app.inject({ method: 'GET', url: '/subscription/plans' })
    expect(response.statusCode).toBe(200)
    const plans = response.json().items as Array<{ plan: string; adsEnabled: boolean; maxQuality: string }>
    expect(plans.map((plan) => plan.plan)).toEqual(['FREE', 'PREMIUM'])
    expect(plans.find((plan) => plan.plan === 'PREMIUM')?.adsEnabled).toBe(false)
    expect(plans.find((plan) => plan.plan === 'PREMIUM')?.maxQuality).toBe('Q1080')
  })

  it('reports the free plan for a new account', async () => {
    const session = await login(harness.app, fixtures.users.viewer.email)
    const response = await harness.app.inject({
      method: 'GET',
      url: '/subscription',
      headers: auth(session.token),
    })
    expect(response.statusCode).toBe(200)
    expect(response.json().subscription).toMatchObject({ plan: 'FREE', status: 'ACTIVE' })
  })

  it('runs the full checkout → activate → entitlement flow', async () => {
    const session = await login(harness.app, fixtures.users.viewer.email)

    const checkout = await harness.app.inject({
      method: 'POST',
      url: '/subscription/checkout',
      headers: auth(session.token),
      payload: { plan: 'PREMIUM', interval: 'month' },
    })
    expect(checkout.statusCode).toBe(200)
    const checkoutSession = checkout.json().session
    expect(checkoutSession.provider).toBe('mock')
    expect(checkoutSession.mock).toBe(true)
    expect(checkoutSession.checkoutUrl).toContain(checkoutSession.sessionId)

    // A pending subscription is recorded before payment completes.
    expect(
      await harness.prisma.subscription.count({
        where: { userId: fixtures.users.viewer.id, status: 'PENDING' },
      }),
    ).toBe(1)

    const activate = await harness.app.inject({
      method: 'POST',
      url: '/subscription/activate',
      headers: auth(session.token),
      payload: { sessionId: checkoutSession.sessionId },
    })
    expect(activate.statusCode).toBe(200)
    expect(activate.json().subscription).toMatchObject({ plan: 'PREMIUM', status: 'ACTIVE' })

    // The denormalised plan on the user must follow.
    const user = await harness.prisma.user.findUnique({ where: { id: fixtures.users.viewer.id } })
    expect(user?.plan).toBe('PREMIUM')

    // Entitlement takes effect on a fresh token.
    const upgraded = await login(harness.app, fixtures.users.viewer.email)
    const playback = await harness.app.inject({
      method: 'GET',
      url: '/watch/test-published',
      headers: auth(upgraded.token),
    })
    expect(playback.json().playback.maxQuality).toBe('Q1080')

    const ad = await harness.app.inject({
      method: 'GET',
      url: '/ads/video-preroll',
      headers: { ...auth(upgraded.token), ...consented('sub-session-0001') },
    })
    expect(ad.json()).toEqual({ ad: null, reason: 'premium' })
  })

  it('rejects an unknown checkout session', async () => {
    const session = await login(harness.app, fixtures.users.viewer.email)
    const response = await harness.app.inject({
      method: 'POST',
      url: '/subscription/activate',
      headers: auth(session.token),
      payload: { sessionId: 'mock_cs_does_not_exist' },
    })
    expect(response.statusCode).toBe(400)
    expect(response.json().error.code).toBe('CHECKOUT_SESSION_INVALID')
  })

  it('refuses checkout for the free plan', async () => {
    const session = await login(harness.app, fixtures.users.viewer.email)
    const response = await harness.app.inject({
      method: 'POST',
      url: '/subscription/checkout',
      headers: auth(session.token),
      payload: { plan: 'FREE' },
    })
    expect(response.statusCode).toBe(400)
    expect(response.json().error.code).toBe('PLAN_NOT_PURCHASABLE')
  })

  it('cancels at period end and keeps access until then', async () => {
    const session = await login(harness.app, fixtures.users.premium.email)
    const response = await harness.app.inject({
      method: 'POST',
      url: '/subscription/cancel',
      headers: auth(session.token),
    })
    expect(response.statusCode).toBe(200)
    const subscription = response.json().subscription
    expect(subscription.cancelAtPeriodEnd).toBe(true)
    expect(subscription.status).toBe('ACTIVE')

    // Still premium right now.
    const playback = await harness.app.inject({
      method: 'GET',
      url: '/watch/test-premium-only',
      headers: auth(session.token),
    })
    expect(playback.statusCode).toBe(200)
  })

  it('404s cancellation when there is nothing to cancel', async () => {
    const session = await login(harness.app, fixtures.users.viewer.email)
    const response = await harness.app.inject({
      method: 'POST',
      url: '/subscription/cancel',
      headers: auth(session.token),
    })
    expect(response.statusCode).toBe(404)
  })

  it('downgrades an expired subscription on read', async () => {
    await harness.prisma.subscription.updateMany({
      where: { userId: fixtures.users.premium.id },
      data: { expiresAt: new Date(Date.now() - 86_400_000) },
    })

    const session = await login(harness.app, fixtures.users.premium.email)
    const response = await harness.app.inject({
      method: 'GET',
      url: '/subscription',
      headers: auth(session.token),
    })
    expect(response.json().subscription).toMatchObject({ plan: 'FREE', status: 'EXPIRED' })

    const user = await harness.prisma.user.findUnique({ where: { id: fixtures.users.premium.id } })
    expect(user?.plan).toBe('FREE')
  })

  it('expires everything due in one batch pass', async () => {
    await harness.prisma.subscription.updateMany({
      where: { userId: fixtures.users.premium.id },
      data: { expiresAt: new Date(Date.now() - 86_400_000) },
    })
    const expired = await harness.ctx.services.subscriptions.expireDue()
    expect(expired).toBe(1)
    const subscription = await harness.prisma.subscription.findFirst({
      where: { userId: fixtures.users.premium.id },
    })
    expect(subscription?.status).toBe('EXPIRED')
  })

  it('requires authentication for every account-scoped route', async () => {
    for (const url of ['/subscription', '/subscription/checkout', '/subscription/cancel']) {
      const response = await harness.app.inject({
        method: url === '/subscription' ? 'GET' : 'POST',
        url,
      })
      expect(response.statusCode).toBe(401)
    }
  })
})
