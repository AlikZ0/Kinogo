<script setup lang="ts">
import { SbButton, SbSpinner } from '@streambox/ui'
import type { PlaybackResponse } from '@streambox/types'

definePageMeta({ layout: 'player' })

const api = useApi()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const id = computed(() => String(route.params.id))
const episodeId = computed(() => (route.query.episode ? String(route.query.episode) : undefined))

const playback = ref<PlaybackResponse | null>(null)
const loading = ref(true)
const failure = ref<{ code: string; message: string } | null>(null)
const autoplayNext = useLocalStorage('sb.autoplayNext', true)
/** Automatic re-ticket attempts, capped so a dead stream cannot loop. */
const reloads = ref(0)
const MAX_RELOADS = 2

/**
 * Playback tickets are short-lived and signed. They are always fetched
 * client-side (never cached in the SSR payload) so a signed URL cannot leak
 * into a CDN-cached HTML document.
 */
async function loadPlayback() {
  loading.value = true
  failure.value = null
  try {
    const response = await api<{ playback: PlaybackResponse }>(
      `/watch/${encodeURIComponent(id.value)}`,
      { query: episodeId.value ? { episodeId: episodeId.value } : {} },
    )
    playback.value = response.playback
  } catch (error) {
    failure.value = toApiFailure(error, 'This title cannot be played right now.')
    playback.value = null
  } finally {
    loading.value = false
  }
}

onMounted(loadPlayback)
watch([id, episodeId], () => {
  reloads.value = 0
  void loadPlayback()
})

/**
 * The player asks for a fresh ticket when its signed URL is rejected. We honour
 * a couple of attempts and then show the error, rather than reloading forever.
 */
async function onRequestReload() {
  if (reloads.value >= MAX_RELOADS) {
    playback.value = null
    failure.value = {
      code: 'STREAM_UNAVAILABLE',
      message: 'The stream could not be loaded. Please try again in a moment.',
    }
    return
  }
  reloads.value++
  await loadPlayback()
}

/** Manual retry from the error state resets the automatic attempt budget. */
async function retry() {
  reloads.value = 0
  await loadPlayback()
}

async function playNext(nextEpisodeId: string) {
  await router.replace({ path: `/watch/${id.value}`, query: { episode: nextEpisodeId } })
}

useSeoMeta({
  title: () => (playback.value ? `Watching ${playback.value.title}` : 'Player'),
  // A player page has nothing to offer a crawler.
  robots: 'noindex,nofollow',
})
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <!-- Slim player chrome: back link only, so the video owns the screen. -->
    <header class="flex items-center gap-3 px-3 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5">
      <button
        type="button"
        class="touch-control rounded-lg p-2 text-slate-300 hover:bg-white/10"
        aria-label="Back"
        @click="router.back()"
      >
        <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M15 6l-6 6 6 6" stroke-linecap="round" />
        </svg>
      </button>
      <p class="min-w-0 flex-1 truncate text-sm font-semibold text-white">
        {{ playback?.title ?? 'Loading…' }}
      </p>
      <label class="hidden items-center gap-2 text-xs text-slate-400 sm:flex">
        <input v-model="autoplayNext" type="checkbox" class="accent-brand-400" />
        Autoplay next
      </label>
    </header>

    <div class="flex flex-1 items-center justify-center px-0 sm:px-5 sm:pb-6">
      <div class="w-full max-w-[1600px]">
        <div v-if="loading" class="grid aspect-video w-full place-items-center bg-ink-900 md:rounded-xl">
          <SbSpinner :size="32">Preparing your stream…</SbSpinner>
        </div>

        <div
          v-else-if="failure"
          class="grid aspect-video w-full place-items-center bg-ink-900 p-6 text-center md:rounded-xl"
        >
          <div class="max-w-md">
            <h1 class="text-lg font-bold text-white">
              {{ failure.code === 'PREMIUM_REQUIRED' ? 'This title needs Premium' : 'Playback unavailable' }}
            </h1>
            <p class="mt-2 text-sm text-slate-400">{{ failure.message }}</p>
            <div class="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
              <SbButton v-if="failure.code === 'PREMIUM_REQUIRED'" @click="navigateTo('/premium')">
                See Premium
              </SbButton>
              <SbButton
                v-else-if="!auth.isAuthenticated"
                @click="navigateTo(`/login?redirect=${encodeURIComponent(route.fullPath)}`)"
              >
                Sign in
              </SbButton>
              <SbButton variant="secondary" @click="retry">Try again</SbButton>
              <SbButton variant="ghost" @click="navigateTo(`/movie/${id}`)">Back to details</SbButton>
            </div>
          </div>
        </div>

        <VideoPlayer
          v-else-if="playback"
          :key="`${id}-${episodeId ?? 'main'}`"
          :playback="playback"
          :slug="id"
          :autoplay-next="autoplayNext"
          @request-reload="onRequestReload"
          @play-next="playNext"
        />

        <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-0">
          <NuxtLink :to="`/movie/${id}`" class="text-sm font-medium text-slate-300 hover:text-white">
            View title details
          </NuxtLink>
          <p v-if="!auth.isAuthenticated" class="text-xs text-slate-500">
            <NuxtLink to="/register" class="text-brand-200 underline decoration-dotted">
              Create an account
            </NuxtLink>
            to save your progress across devices.
          </p>
        </div>
      </div>
    </div>
  </div>
</template>
