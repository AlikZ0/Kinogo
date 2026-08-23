import { expect, test } from '@playwright/test'
import { API_URL, acceptAllConsent, rejectNonEssentialConsent, trackAdRequests, visit, waitForHydration } from './helpers'

test.describe('consent manager', () => {
  test('is shown on the first visit and remembered afterwards', async ({ page }) => {
    await visit(page, '/')
    // Client-only by design, so it appears just after hydration.
    await expect(page.getByRole('button', { name: 'Accept all' })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('button', { name: 'Reject non-essential' })).toBeVisible()

    await acceptAllConsent(page)
    await expect(page.getByRole('button', { name: 'Accept all' })).toBeHidden()

    // A reload must not ask again.
    await page.reload()
    await waitForHydration(page)
    await expect(page.getByRole('button', { name: 'Accept all' })).toBeHidden()
  })

  test('requests no ad while advertising consent is withheld', async ({ page }) => {
    const adRequests = trackAdRequests(page)
    await visit(page, '/')
    await rejectNonEssentialConsent(page)
    await visit(page, '/movies')
    await page.waitForTimeout(2000)

    // Slots may be queried, but the server must answer "no_consent" and no
    // creative may be fetched. The client short-circuits, so nothing is sent.
    expect(adRequests.filter((entry) => entry.includes('/ads/'))).toHaveLength(0)
  })

  test('requests ads once advertising consent is granted', async ({ page }) => {
    await visit(page, '/')
    await acceptAllConsent(page)

    // Wait for the request itself rather than a fixed delay.
    const adRequest = page.waitForRequest(
      (request) => request.url().startsWith(`${API_URL}/ads/`),
      { timeout: 20_000 },
    )
    await visit(page, '/movies')
    await expect(adRequest).resolves.toBeTruthy()
  })

  test('preferences can be changed from the footer', async ({ page }) => {
    await visit(page, '/')
    await acceptAllConsent(page)

    await page.getByRole('button', { name: 'Manage cookie preferences' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Cookie preferences' })
    await expect(dialog).toBeVisible()
    // Essential storage cannot be switched off.
    await expect(dialog.getByText('Always on')).toBeVisible()

    /*
     * Withdraw advertising consent and save. The switch is a visually hidden
     * checkbox inside its label, so click the label the way a viewer would —
     * the input itself has no clickable box of its own.
     */
    const advertising = dialog.getByLabel('Allow Advertising')
    await dialog.locator('label:has(input[aria-label="Allow Advertising"])').click()
    await expect(advertising).not.toBeChecked()
    await dialog.getByRole('button', { name: 'Save preferences' }).click()
    await expect(dialog).toBeHidden()

    // The decision must survive a reload.
    await page.reload()
    await waitForHydration(page)
    await page.getByRole('button', { name: 'Manage cookie preferences' }).first().click()
    await expect(
      page.getByRole('dialog', { name: 'Cookie preferences' }).getByLabel('Allow Advertising'),
    ).not.toBeChecked()
  })
})
