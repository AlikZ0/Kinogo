import { expect, test } from '@playwright/test'
import { acceptAllConsent, visit } from './helpers'

test.describe('browsing', () => {
  test.beforeEach(async ({ page }) => {
    await visit(page, '/')
    await acceptAllConsent(page)
  })

  test('the home page renders a hero and content rows', async ({ page }) => {
    await expect(page.locator('h1')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Trending now' })).toBeVisible()
    await expect(page.locator('a[href^="/movie/"]').first()).toBeVisible()
  })

  test('the catalogue filters by genre through the URL', async ({ page }) => {
    await visit(page, '/movies?genre=drama')
    await expect(page.getByRole('heading', { name: 'Catalogue' })).toBeVisible()
    const cards = page.locator('a[href^="/movie/"]')
    await expect(cards.first()).toBeVisible()
    const count = await cards.count()
    expect(count).toBeGreaterThan(0)
  })

  test('sorting alphabetically reorders the grid', async ({ page }) => {
    await visit(page, '/movies?sort=alphabetical')
    await expect(page.locator('a[href^="/movie/"]').first()).toBeVisible()

    // Poster alt text is the reliable title source: the visible caption is
    // hidden behind a hover state on desktop.
    const alts = await page.locator('a[href^="/movie/"] img').evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLImageElement).alt.replace(/ poster$/, '')),
    )
    const sample = alts.filter(Boolean).slice(0, 6)
    expect(sample.length).toBeGreaterThan(1)
    expect(sample).toEqual([...sample].sort((a, b) => a.localeCompare(b)))
  })

  test('a movie page shows metadata, licence note and actions', async ({ page }) => {
    await visit(page, '/movies')
    await page.locator('a[href^="/movie/"]').first().click()
    await page.waitForURL(/\/movie\//)

    await expect(page.locator('h1')).toBeVisible()
    await expect(page.getByRole('button', { name: /Watch now|Resume/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /favourites/i })).toBeVisible()
    await expect(page.getByText('Licence and attribution')).toBeVisible()
  })

  test('search finds a seeded title', async ({ page }) => {
    await visit(page, '/search')
    // Scoped to the page: the header overlay has an identically labelled input.
    await page.locator('main input[type="search"]').fill('Neon')
    await expect(page.locator('a[href^="/movie/"]').first()).toBeVisible()
    await expect(page).toHaveURL(/q=Neon/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Search')
  })

  test('the header search overlay autocompletes', async ({ page }) => {
    await page.getByRole('button', { name: 'Search' }).click()
    const overlay = page.getByRole('dialog', { name: 'Search the catalogue' })
    await overlay.locator('input[type="search"]').fill('Deep')
    await expect(overlay).toContainText('Deep Field', { timeout: 20_000 })
  })

  test('an unknown title renders the 404 page', async ({ page }) => {
    const response = await page.goto('/movie/this-title-does-not-exist')
    expect(response?.status()).toBe(404)
    await expect(page.getByRole('heading', { name: /could not find/i })).toBeVisible()
  })
})
