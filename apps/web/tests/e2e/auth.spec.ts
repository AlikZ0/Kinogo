import { expect, test } from '@playwright/test'
import { ACCOUNTS, acceptAllConsent, signIn, uniqueEmail, visit, waitForHydration } from './helpers'

test.describe('accounts', () => {
  test.beforeEach(async ({ page }) => {
    await visit(page, '/')
    await acceptAllConsent(page)
  })

  test('registers, stays signed in across a reload, and signs out', async ({ page }) => {
    const email = uniqueEmail()

    await visit(page, '/register')
    await page.fill('#email', email)
    await page.fill('#password', 'Str0ngPassword!')
    await page.fill('#name', 'E2E Tester')
    await page.getByLabel(/I agree to the/).check()
    // Scoped to the form: the header carries a link with the same label.
    await page.getByRole('main').getByRole('button', { name: 'Create account' }).click()
    await page.waitForURL('/')

    // The account menu proves the session is live.
    await visit(page, '/account')
    await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible()
    await expect(page.locator('#email')).toHaveValue(email)

    // A hard reload must restore the session from the refresh cookie.
    await page.reload()
    await waitForHydration(page)
    await expect(page.locator('#email')).toHaveValue(email)

    // Sign out through the account menu and confirm the session is gone.
    await visit(page, '/')
    await page.locator('header').getByRole('button', { expanded: false }).last().click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    // Scoped to the header: the mobile bottom nav carries its own Sign in link.
    await expect(page.locator('header').getByRole('link', { name: 'Sign in' })).toBeVisible()
  })

  test('shows the password policy as you type', async ({ page }) => {
    await visit(page, '/register')
    await page.fill('#password', 'weak')
    await expect(page.getByText(/at least 10 characters/i)).toBeVisible()
  })

  test('rejects a wrong password with a safe message', async ({ page }) => {
    await visit(page, '/login')
    await page.fill('#email', ACCOUNTS.freeViewer.email)
    await page.fill('#password', 'DefinitelyWrong1!')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText(/invalid email or password/i)).toBeVisible()
  })

  test('sends the visitor back to where they came from after signing in', async ({ page }) => {
    await visit(page, '/favorites')
    await page.waitForURL(/\/login\?redirect=/)
    await page.fill('#email', ACCOUNTS.freeViewer.email)
    await page.fill('#password', ACCOUNTS.freeViewer.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL('/favorites')
    await expect(page.getByRole('heading', { name: 'Favourites' })).toBeVisible()
  })

  test('the forgot-password flow never reveals whether an account exists', async ({ page }) => {
    await visit(page, '/forgot-password')
    await page.fill('#email', 'definitely-not-a-user@test.local')
    await page.getByRole('button', { name: 'Send reset link' }).click()
    await expect(page.getByText(/a reset link is on its way/i)).toBeVisible()
  })

  test('favourites persist for a signed-in viewer', async ({ page }) => {
    await signIn(page, ACCOUNTS.freeViewer)
    await visit(page, '/movie/deep-field')

    const add = page.getByRole('button', { name: /Add to favourites/ })
    const remove = page.getByRole('button', { name: /In favourites/ })

    if (await remove.isVisible().catch(() => false)) {
      await remove.click()
      await expect(add).toBeVisible()
    }

    await add.click()
    await expect(remove).toBeVisible()

    await visit(page, '/favorites')
    await expect(page.getByRole('heading', { name: 'Favourites' })).toBeVisible()
    await expect(page.locator('a[href="/movie/deep-field"]').first()).toBeVisible()
  })
})
