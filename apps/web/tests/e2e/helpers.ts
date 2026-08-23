import type { Page } from '@playwright/test'

export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000'

/** Seeded accounts (see apps/api/prisma/seed.ts). */
export const ACCOUNTS = {
  freeViewer: { email: 'viewer6@streambox.local', password: 'User12345!' },
  premiumViewer: { email: 'viewer1@streambox.local', password: 'User12345!' },
  moderator: { email: 'moderator@streambox.local', password: 'Admin12345!' },
}

/**
 * Waits until Vue has hydrated the page.
 *
 * Without this, `fill()` writes into the DOM before the model is bound and the
 * value is discarded on hydration — which looks like a broken form.
 */
export async function waitForHydration(page: Page): Promise<void> {
  await page.waitForSelector('html[data-hydrated="true"]', { timeout: 30_000 })
}

/** `page.goto` plus a hydration wait. Use this everywhere. */
export async function visit(page: Page, path: string): Promise<void> {
  await page.goto(path)
  await waitForHydration(page)
}

/**
 * Accepts every consent category.
 *
 * The banner is rendered client-only (the surrounding page is edge-cached), so
 * it appears a tick after hydration — it has to be *waited* for, not probed
 * once. A timeout means the decision was already made in this context.
 */
export async function acceptAllConsent(page: Page): Promise<void> {
  await waitForHydration(page)
  const accept = page.getByRole('button', { name: 'Accept all' })
  try {
    await accept.waitFor({ state: 'visible', timeout: 10_000 })
  } catch {
    return
  }
  await accept.click()
  // The banner disappearing is proof the click was actually handled.
  await accept.waitFor({ state: 'hidden', timeout: 15_000 })
}

export async function rejectNonEssentialConsent(page: Page): Promise<void> {
  await waitForHydration(page)
  const reject = page.getByRole('button', { name: 'Reject non-essential' })
  try {
    await reject.waitFor({ state: 'visible', timeout: 10_000 })
  } catch {
    return
  }
  await reject.click()
  await reject.waitFor({ state: 'hidden', timeout: 15_000 })
}

export async function signIn(
  page: Page,
  account: { email: string; password: string } = ACCOUNTS.freeViewer,
): Promise<void> {
  await visit(page, '/login')
  await page.fill('#email', account.email)
  await page.fill('#password', account.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 })
}

/** A unique email so registration tests can run repeatedly. */
export function uniqueEmail(): string {
  return `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.local`
}

/**
 * Records every request the page makes to an ad *API* endpoint.
 *
 * Scoped to the API origin so Nuxt's own dev-server module URLs (which contain
 * `/components/ads/…`) are not mistaken for ad traffic.
 */
export function trackAdRequests(page: Page): string[] {
  const seen: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (url.startsWith(`${API_URL}/ads/`)) seen.push(`${request.method()} ${url}`)
  })
  return seen
}
