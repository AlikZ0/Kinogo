import { expect, test } from '@playwright/test'
import { ACCOUNTS, acceptAllConsent, signIn, trackAdRequests, visit } from './helpers'

test.describe('player', () => {
  test('renders the player surface and controls for a free viewer', async ({ page }) => {
    await visit(page, '/')
    await acceptAllConsent(page)
    await signIn(page, ACCOUNTS.freeViewer)

    await visit(page, '/watch/deep-field')
    await expect(page.locator('video').first()).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('View title details')).toBeVisible()
  })

  test('runs a pre-roll before content for a free viewer', async ({ page }) => {
    const adRequests = trackAdRequests(page)
    await visit(page, '/')
    await acceptAllConsent(page)
    await signIn(page, ACCOUNTS.freeViewer)

    await visit(page, '/watch/cinders-of-arcadia')
    await page.waitForTimeout(4000)

    // The player asked for the pre-roll placement and reported the funnel.
    expect(adRequests.some((entry) => entry.includes('GET'))).toBe(true)
    expect(adRequests.some((entry) => entry.includes('/ads/events'))).toBe(true)
  })

  test('requests no ad for a premium viewer', async ({ page }) => {
    await visit(page, '/')
    await acceptAllConsent(page)
    await signIn(page, ACCOUNTS.premiumViewer)

    // Tracking starts only now: the anonymous visit above is legitimately
    // served ads, and would mask the assertion.
    const adRequests = trackAdRequests(page)
    await visit(page, '/watch/cinders-of-arcadia')
    await page.waitForTimeout(4000)
    expect(adRequests).toHaveLength(0)
  })

  test('offers 1080p to a premium viewer and locks it for a free one', async ({ request }) => {
    const free = await request.post(`${process.env.E2E_API_URL ?? 'http://localhost:4000'}/auth/login`, {
      data: ACCOUNTS.freeViewer,
    })
    const freeToken = (await free.json()).tokens.accessToken
    const freePlayback = await request.get(
      `${process.env.E2E_API_URL ?? 'http://localhost:4000'}/watch/deep-field`,
      { headers: { authorization: `Bearer ${freeToken}` } },
    )
    expect((await freePlayback.json()).playback.maxQuality).toBe('Q720')

    const premium = await request.post(
      `${process.env.E2E_API_URL ?? 'http://localhost:4000'}/auth/login`,
      { data: ACCOUNTS.premiumViewer },
    )
    const premiumToken = (await premium.json()).tokens.accessToken
    const premiumPlayback = await request.get(
      `${process.env.E2E_API_URL ?? 'http://localhost:4000'}/watch/deep-field`,
      { headers: { authorization: `Bearer ${premiumToken}` } },
    )
    expect((await premiumPlayback.json()).playback.maxQuality).toBe('Q1080')
  })

  test('prompts an anonymous visitor to create an account', async ({ page }) => {
    await visit(page, '/')
    await acceptAllConsent(page)
    await visit(page, '/watch/deep-field')
    await expect(page.getByRole('link', { name: 'Create an account' })).toBeVisible({
      timeout: 30_000,
    })
  })
})
