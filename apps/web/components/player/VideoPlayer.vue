<script setup lang="ts">
import { SbButton, formatTimecode } from '@streambox/ui'
import { WATCH } from '@streambox/config'
import type { AdBreak, AdCreative, PlaybackResponse } from '@streambox/types'

const props = defineProps<{
  playback: PlaybackResponse
  /** Used for the "back to details" link and progress reporting. */
  slug: string
  /** Autoplay the next episode when this one finishes. */
  autoplayNext?: boolean
}>()

const emit = defineEmits<{ requestReload: []; playNext: [episodeId: string] }>()

const api = useApi()
const auth = useAuthStore()
const { requestAd } = useAds()
const engine = usePlayerEngine()
/** Template ref target for the media element owned by the engine. */
const videoEl = engine.video

const container = ref<HTMLElement | null>(null)
const controlsVisible = ref(true)
const menu = ref<'none' | 'quality' | 'subtitles'>('none')
const fullscreen = ref(false)
const activeAd = ref<AdCreative | null>(null)
const upgradeHint = ref(false)
const scrubbing = ref(false)

let hideTimer: ReturnType<typeof setTimeout> | null = null
let progressTimer: ReturnType<typeof setInterval> | null = null
let lastTapAt = 0

/** Breaks still to play, keyed so each fires exactly once. */
const pendingBreaks = ref<AdBreak[]>([])
const playedBreaks = new Set<string>()

const isTouch = computed(() => import.meta.client && matchMedia('(hover: none)').matches)

/* ------------------------------------------------------------- ad handling */

function breakKey(item: AdBreak) {
  return `${item.type}:${item.offsetSeconds}`
}

async function runBreak(item: AdBreak): Promise<boolean> {
  if (playedBreaks.has(breakKey(item))) return false
  playedBreaks.add(breakKey(item))

  const response = await requestAd(
    // Placement ids come from the server-side plan; slug lookup also works.
    item.placementId,
    { movieId: props.playback.movieId, positionSeconds: engine.currentTime.value },
  )
  if (!response.ad) return false

  engine.pause()
  activeAd.value = response.ad
  return true
}

function onAdFinished() {
  activeAd.value = null
  void engine.play()
}

/** Mid-roll trigger: fires when playback crosses a scheduled offset. */
watch(engine.currentTime, (time) => {
  if (activeAd.value) return
  const due = pendingBreaks.value.find(
    (item) => item.type === 'MIDROLL' && time >= item.offsetSeconds && !playedBreaks.has(breakKey(item)),
  )
  if (due) void runBreak(due)
})

watch(engine.ended, async (finished) => {
  if (!finished) return
  await reportProgress(true)

  const postroll = pendingBreaks.value.find((item) => item.type === 'POSTROLL')
  if (postroll && !playedBreaks.has(breakKey(postroll))) {
    // The post-roll must not block navigation, so ignore a no-fill.
    await runBreak(postroll)
  }

  if (props.autoplayNext && props.playback.nextEpisode) {
    emit('playNext', props.playback.nextEpisode.id)
  }
})

// An expired signed URL is recoverable: ask the page for a fresh ticket.
watch(engine.error, (value) => {
  if (value === 'expired') emit('requestReload')
})

/* ---------------------------------------------------------------- progress */

async function reportProgress(completed = false) {
  if (!auth.isAuthenticated) return
  const seconds = Math.floor(engine.currentTime.value)
  if (seconds <= 0 && !completed) return
  try {
    await api(`/watch/${encodeURIComponent(props.slug)}/progress`, {
      method: 'POST',
      body: {
        progressSeconds: seconds,
        durationSeconds: Math.floor(engine.duration.value) || undefined,
        completed: completed || undefined,
      },
    })
  } catch {
    // Losing one heartbeat is fine; the next one carries the same position.
  }
}

/* ------------------------------------------------------------------- chrome */

function showControls() {
  controlsVisible.value = true
  if (hideTimer) clearTimeout(hideTimer)
  if (!engine.playing.value) return
  hideTimer = setTimeout(() => {
    if (menu.value === 'none' && !scrubbing.value) controlsVisible.value = false
  }, 3200)
}

function onSurfaceTap(event: MouseEvent | TouchEvent) {
  if (activeAd.value) return
  const now = Date.now()

  // Double-tap on the left/right third seeks, like the native mobile players.
  if (isTouch.value && now - lastTapAt < 300) {
    const target = container.value
    const point = 'touches' in event ? event.changedTouches?.[0]?.clientX : event.clientX
    if (target && point !== undefined) {
      const bounds = target.getBoundingClientRect()
      const relative = (point - bounds.left) / bounds.width
      if (relative < 0.33) {
        engine.skip(-10)
        return
      }
      if (relative > 0.67) {
        engine.skip(10)
        return
      }
    }
  }
  lastTapAt = now

  if (isTouch.value) {
    controlsVisible.value = !controlsVisible.value
    if (controlsVisible.value) showControls()
    return
  }
  engine.toggle()
}

function seekFromEvent(event: MouseEvent | TouchEvent, element: HTMLElement) {
  const bounds = element.getBoundingClientRect()
  const point = 'touches' in event ? (event.touches[0]?.clientX ?? 0) : event.clientX
  const ratio = Math.min(1, Math.max(0, (point - bounds.left) / bounds.width))
  engine.seek(ratio * engine.duration.value)
}

function onScrubStart(event: MouseEvent | TouchEvent) {
  scrubbing.value = true
  seekFromEvent(event, event.currentTarget as HTMLElement)
}

function onScrubMove(event: MouseEvent | TouchEvent) {
  if (!scrubbing.value) return
  seekFromEvent(event, event.currentTarget as HTMLElement)
}

function onScrubEnd() {
  scrubbing.value = false
  showControls()
}

async function toggleFullscreen() {
  const element = container.value
  const media = engine.video.value as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
  if (!element) return

  if (document.fullscreenElement) {
    await document.exitFullscreen()
    return
  }
  if (element.requestFullscreen) {
    await element.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})
    // Landscape is the right orientation for video on a phone.
    const orientation = screen.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void> }) | undefined
    await orientation?.lock?.('landscape').catch(() => {})
    return
  }
  // iPhone Safari only allows fullscreen on the video element itself.
  media?.webkitEnterFullscreen?.()
}

function pickQuality(levelIndex: number, locked: boolean) {
  if (locked) {
    upgradeHint.value = true
    return
  }
  engine.selectQuality(levelIndex)
  menu.value = 'none'
}

function onKeydown(event: KeyboardEvent) {
  if (activeAd.value) return
  const tag = (event.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA') return

  const actions: Record<string, () => void> = {
    ' ': () => engine.toggle(),
    k: () => engine.toggle(),
    ArrowLeft: () => engine.skip(-5),
    ArrowRight: () => engine.skip(5),
    j: () => engine.skip(-10),
    l: () => engine.skip(10),
    ArrowUp: () => engine.setVolume(engine.volume.value + 0.1),
    ArrowDown: () => engine.setVolume(engine.volume.value - 0.1),
    m: () => engine.toggleMute(),
    f: () => void toggleFullscreen(),
    c: () =>
      engine.selectSubtitle(
        engine.activeSubtitle.value === -1 ? (engine.subtitleTracks.value[0]?.index ?? -1) : -1,
      ),
  }
  const action = actions[event.key]
  if (!action) return
  event.preventDefault()
  action()
  showControls()
}

/* ------------------------------------------------------------------ startup */

onMounted(async () => {
  engine.bind()
  await engine.attach(props.playback)
  pendingBreaks.value = [...props.playback.adBreaks]

  const media = engine.video.value
  if (media && props.playback.startPositionSeconds > 0) {
    const seekOnce = () => {
      media.currentTime = props.playback.startPositionSeconds
      media.removeEventListener('loadedmetadata', seekOnce)
    }
    media.addEventListener('loadedmetadata', seekOnce)
  }

  // Pre-roll runs before the first frame of content.
  const preroll = pendingBreaks.value.find((item) => item.type === 'PREROLL')
  if (preroll) {
    const shown = await runBreak(preroll)
    if (!shown) void engine.play()
  } else {
    void engine.play()
  }

  document.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', onFullscreenChange)
  progressTimer = setInterval(() => {
    if (engine.playing.value) void reportProgress()
  }, WATCH.progressIntervalSeconds * 1000)
})

function onFullscreenChange() {
  fullscreen.value = Boolean(document.fullscreenElement)
}

onBeforeUnmount(() => {
  void reportProgress()
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  if (progressTimer) clearInterval(progressTimer)
  if (hideTimer) clearTimeout(hideTimer)
})

// Report where the viewer stopped when the tab goes away.
if (import.meta.client) {
  useEventListener(document, 'visibilitychange', () => {
    if (document.visibilityState === 'hidden') void reportProgress()
  })
}
</script>

<template>
  <div
    ref="container"
    class="group relative aspect-video w-full overflow-hidden bg-black md:rounded-xl"
    :class="fullscreen ? 'h-dvh w-screen rounded-none' : ''"
    @mousemove="showControls"
    @mouseleave="engine.playing.value && (controlsVisible = false)"
  >
    <video
      ref="videoEl"
      class="h-full w-full bg-black"
      playsinline
      preload="metadata"
      crossorigin="anonymous"
      @click="onSurfaceTap"
      @touchend.passive="onSurfaceTap"
    >
      <track
        v-for="track in playback.subtitles"
        :key="track.url"
        kind="subtitles"
        :label="track.label"
        :srclang="track.language"
        :src="track.url"
      />
    </video>

    <!-- Buffering indicator -->
    <div v-if="engine.waiting.value && !activeAd" class="pointer-events-none absolute inset-0 grid place-items-center">
      <span class="h-12 w-12 animate-spin rounded-full border-[3px] border-white/30 border-t-white" />
    </div>

    <!-- Fatal, non-recoverable error -->
    <div
      v-if="engine.error.value && engine.error.value !== 'expired'"
      class="absolute inset-0 grid place-items-center bg-black/80 p-6 text-center"
    >
      <div>
        <p class="text-base font-semibold text-white">{{ engine.error.value }}</p>
        <SbButton class="mt-4" variant="secondary" @click="emit('requestReload')">Try again</SbButton>
      </div>
    </div>

    <AdBreakOverlay
      v-if="activeAd"
      :ad="activeAd"
      :movie-id="playback.movieId"
      @finished="onAdFinished"
    />

    <!-- Centre play affordance when paused -->
    <button
      v-if="!engine.playing.value && !activeAd && !engine.waiting.value"
      type="button"
      class="absolute inset-0 grid place-items-center"
      aria-label="Play"
      @click="engine.play()"
    >
      <span class="grid h-16 w-16 place-items-center rounded-full bg-white/15 backdrop-blur transition hover:scale-105 hover:bg-white/25">
        <svg viewBox="0 0 24 24" class="h-8 w-8 translate-x-0.5 text-white" fill="currentColor">
          <path d="M8 5l11 7-11 7z" />
        </svg>
      </span>
    </button>

    <!-- Controls -->
    <Transition name="chrome">
      <div
        v-show="controlsVisible && !activeAd"
        class="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-10 sm:px-5"
      >
        <!-- Seek bar -->
        <div
          class="group/seek relative -mx-1 cursor-pointer px-1 py-3 touch-control"
          role="slider"
          :aria-valuemin="0"
          :aria-valuemax="Math.round(engine.duration.value)"
          :aria-valuenow="Math.round(engine.currentTime.value)"
          aria-label="Seek"
          tabindex="0"
          @mousedown="onScrubStart"
          @mousemove="onScrubMove"
          @mouseup="onScrubEnd"
          @mouseleave="onScrubEnd"
          @touchstart.passive="onScrubStart"
          @touchmove.passive="onScrubMove"
          @touchend.passive="onScrubEnd"
        >
          <div class="h-1 w-full overflow-hidden rounded-full bg-white/25 transition-all group-hover/seek:h-1.5">
            <div class="absolute h-full rounded-full bg-white/30" :style="{ width: `${engine.bufferedPercent.value}%` }" />
            <div class="relative h-full rounded-full bg-brand-400" :style="{ width: `${engine.progressPercent.value}%` }" />
          </div>
          <span
            class="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-brand-300 opacity-0 transition group-hover/seek:opacity-100"
            :style="{ left: `calc(${engine.progressPercent.value}% - 6px)` }"
          />
        </div>

        <div class="flex items-center gap-1.5 sm:gap-3">
          <button type="button" class="touch-control rounded-md p-2 text-white hover:bg-white/15" :aria-label="engine.playing.value ? 'Pause' : 'Play'" @click="engine.toggle()">
            <svg v-if="engine.playing.value" viewBox="0 0 24 24" class="h-6 w-6" fill="currentColor">
              <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
            </svg>
            <svg v-else viewBox="0 0 24 24" class="h-6 w-6" fill="currentColor">
              <path d="M8 5l11 7-11 7z" />
            </svg>
          </button>

          <button type="button" class="touch-control hidden rounded-md p-2 text-white hover:bg-white/15 sm:block" aria-label="Back 10 seconds" @click="engine.skip(-10)">
            <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 8L7 12l4 4M20 12a8 8 0 00-8-8H7" stroke-linecap="round" />
            </svg>
          </button>

          <!-- Volume: hidden on touch, where the hardware keys own it. -->
          <div class="hidden items-center gap-1.5 md:flex">
            <button type="button" class="rounded-md p-2 text-white hover:bg-white/15" :aria-label="engine.muted.value ? 'Unmute' : 'Mute'" @click="engine.toggleMute()">
              <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8">
                <path d="M4 10v4h3l4 3V7L7 10H4z" stroke-linecap="round" />
                <path v-if="!engine.muted.value" d="M15 9.5a3.5 3.5 0 010 5M17.5 7a7 7 0 010 10" stroke-linecap="round" />
                <path v-else d="M16 10l4 4M20 10l-4 4" stroke-linecap="round" />
              </svg>
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              :value="engine.muted.value ? 0 : engine.volume.value"
              class="h-1 w-20 accent-brand-400"
              aria-label="Volume"
              @input="engine.setVolume(Number(($event.target as HTMLInputElement).value))"
            />
          </div>

          <span class="ml-1 select-none font-mono text-xs text-slate-200 sm:text-sm">
            {{ formatTimecode(engine.currentTime.value) }}
            <span class="text-slate-500">/ {{ formatTimecode(engine.duration.value) }}</span>
          </span>

          <div class="ml-auto flex items-center gap-1 sm:gap-1.5">
            <SbButton
              v-if="playback.nextEpisode"
              size="sm"
              variant="ghost"
              class="hidden sm:inline-flex"
              @click="emit('playNext', playback.nextEpisode.id)"
            >
              Next episode
            </SbButton>

            <!-- Subtitles -->
            <div class="relative">
              <button
                type="button"
                class="touch-control rounded-md p-2 hover:bg-white/15"
                :class="engine.activeSubtitle.value >= 0 ? 'text-brand-300' : 'text-white'"
                aria-label="Subtitles"
                @click="menu = menu === 'subtitles' ? 'none' : 'subtitles'"
              >
                <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8">
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="M7 14h4M13 14h4" stroke-linecap="round" />
                </svg>
              </button>
              <div v-if="menu === 'subtitles'" class="sb-card absolute bottom-12 right-0 w-44 p-1.5">
                <button
                  type="button"
                  class="block w-full rounded-md px-3 py-2 text-left text-sm"
                  :class="engine.activeSubtitle.value === -1 ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/10'"
                  @click="engine.selectSubtitle(-1); menu = 'none'"
                >
                  Off
                </button>
                <button
                  v-for="track in engine.subtitleTracks.value"
                  :key="track.index"
                  type="button"
                  class="block w-full rounded-md px-3 py-2 text-left text-sm"
                  :class="engine.activeSubtitle.value === track.index ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/10'"
                  @click="engine.selectSubtitle(track.index); menu = 'none'"
                >
                  {{ track.label }}
                </button>
                <p v-if="!engine.subtitleTracks.value.length" class="px-3 py-2 text-xs text-slate-500">
                  No subtitle tracks for this title.
                </p>
              </div>
            </div>

            <!-- Quality -->
            <div class="relative">
              <button
                type="button"
                class="touch-control rounded-md px-2 py-2 text-xs font-semibold text-white hover:bg-white/15"
                aria-label="Video quality"
                @click="menu = menu === 'quality' ? 'none' : 'quality'"
              >
                {{ engine.selectedLevel.value === -1 ? 'AUTO' : (engine.qualityChoices.value.find((q) => q.levelIndex === engine.selectedLevel.value)?.label ?? 'AUTO') }}
              </button>
              <div v-if="menu === 'quality'" class="sb-card absolute bottom-12 right-0 w-48 p-1.5">
                <button
                  v-for="choice in engine.qualityChoices.value"
                  :key="choice.levelIndex"
                  type="button"
                  class="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm"
                  :class="[
                    engine.selectedLevel.value === choice.levelIndex ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/10',
                    choice.locked ? 'opacity-60' : '',
                  ]"
                  @click="pickQuality(choice.levelIndex, choice.locked)"
                >
                  {{ choice.label }}
                  <svg v-if="choice.locked" viewBox="0 0 24 24" class="h-4 w-4 text-accent-400" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="5" y="11" width="14" height="9" rx="2" />
                    <path d="M8 11V8a4 4 0 018 0v3" stroke-linecap="round" />
                  </svg>
                </button>
                <p v-if="engine.usingNativeHls.value" class="px-3 py-2 text-[11px] leading-snug text-slate-500">
                  This browser manages quality natively.
                </p>
              </div>
            </div>

            <button type="button" class="touch-control rounded-md p-2 text-white hover:bg-white/15" :aria-label="fullscreen ? 'Exit fullscreen' : 'Fullscreen'" @click="toggleFullscreen">
              <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8">
                <path v-if="!fullscreen" d="M4 9V4h5M20 15v5h-5M20 9V4h-5M4 15v5h5" stroke-linecap="round" />
                <path v-else d="M9 4v5H4M15 20v-5h5M15 4v5h5M9 20v-5H4" stroke-linecap="round" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Premium upsell shown when a locked rendition is tapped -->
    <div v-if="upgradeHint" class="absolute inset-0 z-30 grid place-items-center bg-black/80 p-6 text-center">
      <div class="max-w-sm">
        <h3 class="text-lg font-bold text-white">Full HD is part of Premium</h3>
        <p class="mt-2 text-sm text-slate-300">
          Premium unlocks 1080p playback and removes every ad.
        </p>
        <div class="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <SbButton @click="navigateTo('/premium')">See Premium</SbButton>
          <SbButton variant="ghost" @click="upgradeHint = false; menu = 'none'">Keep watching</SbButton>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.chrome-enter-active,
.chrome-leave-active {
  transition: opacity 0.2s ease;
}
.chrome-enter-from,
.chrome-leave-to {
  opacity: 0;
}
</style>
