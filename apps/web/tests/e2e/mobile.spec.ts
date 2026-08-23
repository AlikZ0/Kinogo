import { expect, test } from '@playwright/test'
import { ACCOUNTS, acceptAllConsent, signIn, visit } from './helpers'

// These assertions only make sense on the touch project.
test.describe('mobile experience', () => {
  test.skip(({ isMobile }) => !isMobile, 'mobile-only assertions')

  test('the bottom navigation is the primary nav', async ({ page }) => {
    await visit(page, '/')
    await acceptAllConsent(page)
    const nav = page.locator('nav[aria-label="Primary"]')
    await expect(nav).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Browse' })).toBeVisible()
  })

  test('a movie card shows its title without hover', async ({ page }) => {
    await visit(page, '/movies')
    await acceptAllConsent(page)
    const card = page.locator('a[href^="/movie/"]').first()
    await expect(card).toBeVisible()
    // The desktop hover overlay is hidden on touch; the caption below the
    // poster is the last paragraph in the card and is always rendered.
    await expect(card.locator('p').last()).toBeVisible()
    await expect(card.locator('p').last()).not.toBeEmpty()
  })

  test('sign-in, search and playback all work on a phone viewport', async ({ page }) => {
    await visit(page, '/')
    await acceptAllConsent(page)
    await signIn(page, ACCOUNTS.freeViewer)

    await visit(page, '/search?q=Deep')
    await page.waitForTimeout(1500)
    await expect(page.locator('a[href^="/movie/"]').first()).toBeVisible()

    await visit(page, '/watch/deep-field')
    await expect(page.locator('video').first()).toBeVisible({ timeout: 30_000 })
  })

  test('the account page is reachable from the bottom navigation', async ({ page }) => {
    await visit(page, '/')
    await acceptAllConsent(page)
    await signIn(page, ACCOUNTS.freeViewer)
    await page.locator('nav[aria-label="Primary"]').getByRole('link', { name: 'History' }).click()
    await page.waitForURL('/history')
    await expect(page.getByRole('heading', { name: 'Watch history' })).toBeVisible()
  })
})
