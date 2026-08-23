<script setup lang="ts">
import { SbButton } from '@streambox/ui'
import type { AdCreative } from '@streambox/types'

/**
 * Plays one linear ad and reports the IAB funnel (start, quartiles, complete,
 * skip, click, error).
 *
 * The main video stays paused underneath; the overlay owns its own media
 * element so the primary stream's buffer is untouched. VAST creatives from a
 * network are handed to the provider SDK; house creatives play directly.
 */
const props = defineProps<{ ad: AdCreative; movieId: string }>()
const emit = defineEmits<{ finished: [] }>()

const { trackAdEvent } = useAds()

/**
 * VAST-style load timeout: a creative that never starts must not hold the
 * feature film hostage, so the break is released and reported as an error.
 */
const LOAD_TIMEOUT_MS = 8000

const media = ref<HTMLVideoElement | null>(null)
let watchdog: ReturnType<typeof setTimeout> | null = null
const elapsed = ref(0)
const total = ref(props.ad.durationSeconds ?? 0)
const failed = ref(false)
const quartilesSent = new Set<number>()

const skipAfter = computed(() => props.ad.skipAfterSeconds)
const canSkip = computed(
  () => skipAfter.value !== null && skipAfter.value !== undefined && elapsed.value >= skipAfter.value,
)
const skipIn = computed(() =>
  skipAfter.value == null ? null : Math.max(0, Math.ceil(skipAfter.value - elapsed.value)),
)
const remaining = computed(() => Math.max(0, Math.ceil(total.value - elapsed.value)))

function track(event: Parameters<typeof trackAdEvent>[1], errorCode?: string) {
  void trackAdEvent(props.ad, event, {
    movieId: props.movieId,
    positionSeconds: elapsed.value,
    errorCode,
  })
}

function clearWatchdog() {
  if (!watchdog) return
  clearTimeout(watchdog)
  watchdog = null
}

function onTimeUpdate() {
  const element = media.value
  if (!element) return
  if (element.currentTime > 0) clearWatchdog()
  elapsed.value = element.currentTime
  if (Number.isFinite(element.duration) && element.duration > 0) total.value = element.duration

  // Quartiles are reported once each, in order.
  const ratio = total.value > 0 ? elapsed.value / total.value : 0
  for (const [threshold, event] of [
    [0.25, 'AD_QUARTILE_25'],
    [0.5, 'AD_QUARTILE_50'],
    [0.75, 'AD_QUARTILE_75'],
  ] as const) {
    if (ratio >= threshold && !quartilesSent.has(threshold)) {
      quartilesSent.add(threshold)
      track(event)
    }
  }
}

function onEnded() {
  clearWatchdog()
  track('AD_COMPLETE')
  emit('finished')
}

function onError() {
  clearWatchdog()
  failed.value = true
  track('AD_ERROR', 'media_error')
  // A broken creative must never block the feature film.
  emit('finished')
}

function skip() {
  clearWatchdog()
  track('AD_SKIP')
  emit('finished')
}

async function click() {
  track('AD_CLICK')
  if (props.ad.clickUrl) {
    // Opened in a new tab so playback is not destroyed.
    window.open(props.ad.clickUrl, '_blank', 'noopener,noreferrer')
  }
}

onMounted(async () => {
  track('AD_IMPRESSION')
  track('AD_START')

  // A VAST tag needs the network's own SDK; without it we cannot render the
  // creative, so we release the break rather than stalling the viewer.
  if (props.ad.vastTagUrl && !props.ad.mediaUrl) {
    const { loadIma } = useAdSdk()
    const ready = await loadIma()
    if (!ready) {
      track('AD_ERROR', 'ima_unavailable')
      emit('finished')
      return
    }
  }

  const element = media.value
  if (!element) {
    // Nothing renderable (no media file and no usable SDK creative).
    track('AD_ERROR', 'no_creative')
    emit('finished')
    return
  }

  watchdog = setTimeout(() => {
    if (elapsed.value > 0) return
    track('AD_ERROR', 'load_timeout')
    emit('finished')
  }, LOAD_TIMEOUT_MS)

  element.volume = 0.85
  try {
    await element.play()
  } catch {
    // Autoplay blocked: the frame stays with a manual play affordance, and the
    // watchdog still releases the break if nothing ever starts.
  }
})

onBeforeUnmount(clearWatchdog)
</script>

<template>
  <div class="absolute inset-0 z-30 flex flex-col bg-black">
    <video
      v-if="ad.mediaUrl"
      ref="media"
      :src="ad.mediaUrl"
      class="h-full w-full object-contain"
      playsinline
      autoplay
      preload="auto"
      @timeupdate="onTimeUpdate"
      @ended="onEnded"
      @error="onError"
    />
    <div v-else class="grid flex-1 place-items-center p-6 text-center">
      <div>
        <p class="text-sm uppercase tracking-widest text-slate-500">Advertisement</p>
        <p class="mt-2 text-lg font-semibold text-white">{{ ad.title }}</p>
      </div>
    </div>

    <div class="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4">
      <span class="pointer-events-auto rounded bg-black/70 px-2 py-1 text-xs font-semibold uppercase tracking-wide text-slate-200">
        Ad · {{ remaining }}s
      </span>
      <button
        v-if="ad.clickUrl"
        type="button"
        class="pointer-events-auto rounded-lg bg-white/15 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur hover:bg-white/25"
        @click="click"
      >
        {{ ad.meta?.cta ?? 'Learn more' }}
      </button>
    </div>

    <div class="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 p-4">
      <div class="h-1 flex-1 overflow-hidden rounded-full bg-white/20">
        <div
          class="h-full bg-accent-500 transition-[width] duration-200"
          :style="{ width: `${total > 0 ? Math.min(100, (elapsed / total) * 100) : 0}%` }"
        />
      </div>
      <SbButton v-if="canSkip" size="sm" variant="secondary" @click="skip">
        Skip ad
        <svg viewBox="0 0 24 24" class="h-4 w-4" fill="currentColor" aria-hidden="true">
          <path d="M5 5l8 7-8 7zM15 5h3v14h-3z" />
        </svg>
      </SbButton>
      <span v-else-if="skipIn !== null" class="text-xs font-medium text-slate-300">
        Skip in {{ skipIn }}s
      </span>
    </div>
  </div>
</template>
