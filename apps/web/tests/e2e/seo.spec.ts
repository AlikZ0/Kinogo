import { expect, test } from '@playwright/test'
import { visit } from './helpers'

test.describe('SEO and crawlability', () => {
  test('a movie page carries OpenGraph, canonical and JSON-LD', async ({ page }) => {
    await visit(page, '/movie/deep-field')

    await expect(page).toHaveTitle(/Deep Field/)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/movie\/deep-field/)
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /Deep Field/)
    await expect(page.locator('meta[property="og:image"]')).toHaveCount(1)
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      'content',
      'summary_large_image',
    )

    const jsonLd = await page.locator('script[type="application/ld+json"]').first().textContent()
    const parsed = JSON.parse(jsonLd ?? '{}')
    expect(parsed['@type']).toBe('Movie')
    expect(parsed.name).toBe('Deep Field')
    expect(parsed.aggregateRating?.bestRating).toBe(10)
  })

  test('robots.txt excludes personal routes and points at the sitemap', async ({ request }) => {
    const response = await request.get('/robots.txt')
    expect(response.status()).toBe(200)
    const body = await response.text()
    expect(body).toContain('Disallow: /watch/')
    expect(body).toContain('Disallow: /account')
    expect(body).toContain('Sitemap:')
  })

  test('the sitemap lists catalogue URLs', async ({ request }) => {
    const response = await request.get('/sitemap.xml')
    expect(response.status()).toBe(200)
    const body = await response.text()
    expect(body).toContain('<urlset')
    expect(body).toContain('/movie/')
    expect(body.match(/<url>/g)?.length ?? 0).toBeGreaterThan(10)
  })

  test('the player page is excluded from indexing', async ({ page }) => {
    await visit(page, '/watch/deep-field')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  })
})
