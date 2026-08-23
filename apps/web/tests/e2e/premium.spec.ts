import { expect, test } from '@playwright/test'
import { acceptAllConsent, uniqueEmail, visit } from './helpers'

test.describe('premium', () => {
  test('lists both plans with the advertising explanation', async ({ page }) => {
    await visit(page, '/premium')
    await acceptAllConsent(page)
    await expect(page.getByRole('heading', { name: 'Free', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Premium', exact: true })).toBeVisible()
    await expect(page.getByText(/How advertising works on the free plan/i)).toBeVisible()
  })

  test('switching to yearly billing lowers the monthly figure', async ({ page }) => {
    await visit(page, '/premium')
    await acceptAllConsent(page)
    const monthly = await page.locator('.sb-card').filter({ hasText: 'Premium' }).first().innerText()
    await page.getByRole('button', { name: /Yearly/ }).click()
    await page.waitForTimeout(400)
    const yearly = await page.locator('.sb-card').filter({ hasText: 'Premium' }).first().innerText()
    expect(yearly).not.toBe(monthly)
    expect(yearly).toContain('Billed')
  })

  test('a brand-new account can subscribe and loses its ads', async ({ page }) => {
    const email = uniqueEmail()
    await visit(page, '/')
    await acceptAllConsent(page)

    await visit(page, '/register')
    await page.fill('#email', email)
    await page.fill('#password', 'Str0ngPassword!')
    await page.getByLabel(/I agree to the/).check()
    await page.getByRole('main').getByRole('button', { name: 'Create account' }).click()
    await page.waitForURL('/')

    await visit(page, '/premium')
    await page.getByRole('button', { name: 'Get Premium' }).click()
    await page.waitForURL(/\/premium\/checkout/, { timeout: 30_000 })
    await expect(page.getByText('Development checkout')).toBeVisible()

    await page.getByRole('button', { name: 'Activate Premium' }).click()
    await page.waitForURL(/\/premium\/success/, { timeout: 30_000 })
    await expect(page.getByRole('heading', { name: 'You are on Premium' })).toBeVisible()

    // The account page must reflect the new plan.
    await visit(page, '/account')
    await expect(page.getByText('Manage subscription')).toBeVisible()
  })

  test('an unauthenticated visitor is asked to sign in first', async ({ page }) => {
    await visit(page, '/premium')
    await acceptAllConsent(page)
    await page.getByRole('button', { name: 'Get Premium' }).click()
    await page.waitForURL(/\/login/)
  })

  test('the advertising page documents the live frequency policy', async ({ page }) => {
    await visit(page, '/advertising')
    await acceptAllConsent(page)
    await expect(page.getByText(/Pre-rolls per session/i)).toBeVisible()
    await expect(page.getByText(/Mid-rolls per hour/i)).toBeVisible()
  })
})
