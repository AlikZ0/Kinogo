<script setup lang="ts">
import type { AdCreative } from '@streambox/types'

/**
 * Native recommendation card — sized to sit inside the catalogue grid so the
 * layout stays even, and always labelled "Sponsored".
 */
const props = defineProps<{ placement: string }>()

const { requestAd, trackAdEvent } = useAds()
const ad = ref<AdCreative | null>(null)
const root = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null
let sent = false

onMounted(async () => {
  const response = await requestAd(props.placement)
  // Native slots never load a third-party SDK; house creatives only.
  ad.value = response.ad?.meta?.sdk ? null : response.ad
  if (!ad.value) return

  await nextTick()
  if (!root.value || typeof IntersectionObserver === 'undefined') return
  observer = new IntersectionObserver(
    (entries) => {
      if (sent) return
      if (entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5)) {
        sent = true
        void trackAdEvent(ad.value!, 'AD_IMPRESSION')
        observer?.disconnect()
      }
    },
    { threshold: [0.5] },
  )
  observer.observe(root.value)
})

onBeforeUnmount(() => observer?.disconnect())

async function onClick() {
  if (!ad.value) return
  await trackAdEvent(ad.value, 'AD_CLICK')
  if (ad.value.clickUrl) await navigateTo(ad.value.clickUrl)
}
</script>

<template>
  <button
    v-if="ad"
    ref="root"
    type="button"
    class="flex aspect-[2/3] w-full flex-col justify-between rounded-xl bg-gradient-to-br from-brand-800/60 to-ink-850 p-4 text-left ring-1 ring-brand-400/20 transition hover:ring-brand-400/60"
    @click="onClick"
  >
    <span class="text-[10px] font-semibold uppercase tracking-wider text-brand-200/80">Sponsored</span>
    <span>
      <span class="block text-base font-bold leading-snug text-white">{{ ad.title }}</span>
      <span v-if="ad.meta?.body" class="mt-2 block text-xs leading-relaxed text-slate-300">
        {{ ad.meta.body }}
      </span>
    </span>
    <span class="inline-flex w-fit rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white">
      {{ ad.meta?.cta ?? 'Learn more' }}
    </span>
  </button>
</template>
