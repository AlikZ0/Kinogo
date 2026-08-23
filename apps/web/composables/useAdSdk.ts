/**
 * Lazy loader for third-party ad SDKs.
 *
 * The script tag is only ever created *after* advertising consent, which is why
 * this lives behind a function instead of a Nuxt plugin: nothing third-party
 * touches the page on first load.
 */
const loaded = new Map<string, Promise<void>>()

function loadScript(src: string, id: string): Promise<void> {
  if (import.meta.server) return Promise.resolve()
  const existing = loaded.get(id)
  if (existing) return existing

  const promise = new Promise<void>((resolve, reject) => {
    if (document.getElementById(id)) return resolve()
    const script = document.createElement('script')
    script.id = id
    script.src = src
    script.async = true
    script.crossOrigin = 'anonymous'
    script.addEventListener('load', () => resolve())
    script.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)))
    document.head.appendChild(script)
  })

  loaded.set(id, promise)
  return promise
}

export function useAdSdk() {
  const consent = useConsentStore()

  /** Google Publisher Tag — display and native placements. */
  async function loadGpt(): Promise<boolean> {
    if (consent.required && !consent.advertising) return false
    try {
      await loadScript('https://securepubads.g.doubleclick.net/tag/js/gpt.js', 'sb-gpt')
      const win = window as unknown as { googletag?: { cmd: Array<() => void> } }
      win.googletag = win.googletag ?? { cmd: [] }
      return true
    } catch {
      return false
    }
  }

  /** Google IMA — VAST video ads inside the player. */
  async function loadIma(): Promise<boolean> {
    if (consent.required && !consent.advertising) return false
    try {
      await loadScript('https://imasdk.googleapis.com/js/sdkloader/ima3.js', 'sb-ima')
      return typeof (window as unknown as { google?: { ima?: unknown } }).google?.ima !== 'undefined'
    } catch {
      return false
    }
  }

  return { loadGpt, loadIma }
}
