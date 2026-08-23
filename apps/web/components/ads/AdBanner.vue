<script setup lang="ts">
import type { AdCreative } from '@streambox/types'

const props = withDefaults(
  defineProps<{
    placement: string
    movieId?: string
    /** Layout hint; also decides the reserved height to avoid layout shift. */
    size?: 'leaderboard' | 'inline'
  }>(),
  { size: 'leaderboard' },
)

const { requestAd, trackAdEvent } = useAds()
const { loadGpt } = useAdSdk()

const ad = ref<AdCreative | null>(null)
const container = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null
let impressionTimer: ReturnType<typeof setTimeout> | null = null
let impressionSent = false

const minHeight = computed(() => (props.size === 'leaderboard' ? 90 : 120))

async function load() {
  const response = await requestAd(props.placement, { movieId: props.movieId })
  ad.value = response.ad
  if (!response.ad) return

  // A Google slot is rendered by the SDK; house creatives render inline.
  if (response.ad.meta?.sdk === 'gpt') {
    const ready = await loadGpt()
    if (!ready) {
      ad.value = null
      return
    }
    defineGoogleSlot(response.ad)
  }
  await nextTick()
  watchVisibility()
}

/**
 * MRC-style viewability: 50% of the creative visible for one second before an
 * impression is counted. Counting on render would inflate the numbers.
 */
function watchVisibility() {
  if (!container.value || impressionSent || typeof IntersectionObserver === 'undefined') return
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          impressionTimer ??= setTimeout(() => {
            if (!ad.value || impressionSent) return
            impressionSent = true
            void trackAdEvent(ad.value, 'AD_IMPRESSION', { movieId: props.movieId ?? null })
            observer?.disconnect()
          }, 1000)
        } else if (impressionTimer) {
          clearTimeout(impressionTimer)
          impressionTimer = null
        }
      }
    },
    { threshold: [0, 0.5, 1] },
  )
  observer.observe(container.value)
}

function defineGoogleSlot(creative: AdCreative) {
  const win = window as unknown as {
    googletag?: {
      cmd: Array<() => void>
      defineSlot?: (path: string, sizes: number[][], id: string) => { addService: (s: unknown) => void } | null
      pubads?: () => { enableSingleRequest: () => void; setRequestNonPersonalizedAds: (v: number) => void }
      enableServices?: () => void
      display?: (id: string) => void
    }
  }
  const googletag = win.googletag
  const adUnitPath = String(creative.meta?.adUnitPath ?? '')
  if (!googletag || !adUnitPath) return

  const domId = `gpt-${creative.placementId}`
  googletag.cmd.push(() => {
    const slot = googletag.defineSlot?.(
      adUnitPath,
      [[creative.width ?? 970, creative.height ?? 90]],
      domId,
    )
    const pubads = googletag.pubads?.()
    if (slot && pubads) {
      slot.addService(pubads)
      pubads.enableSingleRequest()
      // No advertising consent for personalisation ⇒ non-personalised request.
      if (creative.meta?.nonPersonalised) pubads.setRequestNonPersonalizedAds(1)
      googletag.enableServices?.()
      googletag.display?.(domId)
    }
  })
}

async function onClick() {
  if (!ad.value) return
  await trackAdEvent(ad.value, 'AD_CLICK', { movieId: props.movieId ?? null })
  if (ad.value.clickUrl) await navigateTo(ad.value.clickUrl)
}

onMounted(load)
onBeforeUnmount(() => {
  observer?.disconnect()
  if (impressionTimer) clearTimeout(impressionTimer)
})
</script>

<template>
  <div v-if="ad" ref="container" class="sb-container my-6">
    <div class="relative overflow-hidden rounded-xl bg-ink-850 ring-1 ring-white/5">
      <span class="absolute right-2 top-2 rounded bg-black/50 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-400">
        Ad
      </span>

      <!-- Google-served slot: the SDK writes into this element. -->
      <div
        v-if="ad.meta?.sdk === 'gpt'"
        :id="`gpt-${ad.placementId}`"
        class="mx-auto"
        :style="{ minHeight: `${minHeight}px` }"
      />

      <!-- First-party house creative. -->
      <button
        v-else
        type="button"
        class="flex w-full items-center gap-4 p-4 text-left transition hover:bg-white/5 sm:p-5"
        :style="{ minHeight: `${minHeight}px` }"
        @click="onClick"
      >
        <span class="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-brand-500/20 text-brand-200">
          <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M4 7h16M4 12h10M4 17h7" stroke-linecap="round" />
          </svg>
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-semibold text-white sm:text-base">{{ ad.title }}</span>
          <span v-if="ad.meta?.body" class="mt-0.5 block text-xs text-slate-400 sm:text-sm">
            {{ ad.meta.body }}
          </span>
        </span>
        <span class="shrink-0 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white">
          {{ ad.meta?.cta ?? 'Learn more' }}
        </span>
      </button>
    </div>
  </div>
</template>
