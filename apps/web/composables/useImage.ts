/**
 * Image URL helper.
 *
 * Poster and backdrop URLs are provider-agnostic strings. When they point at a
 * CDN that supports resize query parameters (the common `?w=&q=` convention
 * used by Cloudflare Images, imgproxy, Thumbor, Vercel and others) we append
 * the requested width so mobile devices never download a desktop-sized asset.
 * Unknown hosts and the API's own generated SVGs are returned untouched.
 */
export function useImage() {
  const config = useRuntimeConfig()

  function optimize(url: string | null | undefined, width: number): string | null {
    if (!url) return null
    // SVG is resolution-independent; resizing it would only add bytes.
    if (url.endsWith('.svg') || url.includes('/placeholder/')) return url
    if (!/^https?:\/\//i.test(url)) return url
    try {
      const parsed = new URL(url)
      // Only rewrite assets we serve ourselves; third-party URLs stay verbatim.
      const own = new URL(config.public.apiBase)
      if (parsed.host !== own.host && !parsed.host.startsWith('cdn.')) return url
      parsed.searchParams.set('w', String(width))
      parsed.searchParams.set('q', '80')
      return parsed.toString()
    } catch {
      return url
    }
  }

  /** `srcset` for the poster grid — 1x/2x at the given layout width. */
  function posterSrcset(url: string | null | undefined, width: number): string | undefined {
    const one = optimize(url, width)
    const two = optimize(url, width * 2)
    if (!one || !two || one === two) return undefined
    return `${one} 1x, ${two} 2x`
  }

  return { optimize, posterSrcset }
}
