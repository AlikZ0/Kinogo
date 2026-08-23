<script setup lang="ts">
import { SbBadge, SbButton, SbRating, ageRatingLabel, formatDuration } from '@streambox/ui'
import type { MovieDetail, MovieSummary } from '@streambox/types'

const api = useApi()
const route = useRoute()
const auth = useAuthStore()
const config = useRuntimeConfig()
const analytics = useAnalytics()

const slug = computed(() => String(route.params.slug))

/**
 * Failures are converted to a plain sentinel inside the handler.
 *
 * A raw fetch error must never reach `useAsyncData`'s error state: it ends up in
 * the SSR payload, and serialising it breaks the payload writer — which turns a
 * clean 404 into a 500 error page. A `{ status }` object always serialises.
 */
const { data } = await useAsyncData(`movie-${slug.value}`, () =>
  api<{ movie: MovieDetail }>(`/movies/${slug.value}`).catch((cause) => ({
    failedWith: toApiStatus(cause),
  })),
)

const failure = computed(() =>
  data.value && 'failedWith' in data.value ? data.value.failedWith : null,
)

if (failure.value !== null) {
  throw createError({
    statusCode: failure.value,
    statusMessage: failure.value === 404 ? 'Title not found' : 'This title could not be loaded',
    fatal: true,
  })
}

const movie = computed(() =>
  data.value && 'movie' in data.value ? data.value.movie : null,
)

// Related titles are a nice-to-have: a failure here must not break the page.
const { data: related } = await useAsyncData(`related-${slug.value}`, () =>
  api<{ items: MovieSummary[] }>(`/movies/${slug.value}/related`, { query: { limit: 12 } }).catch(
    () => ({ items: [] as MovieSummary[] }),
  ),
)

const favorite = ref(false)
const favoriteBusy = ref(false)
const trailerOpen = ref(false)

watch(
  movie,
  (value) => {
    favorite.value = value?.isFavorite ?? false
  },
  { immediate: true },
)

onMounted(() => {
  if (movie.value) analytics.track('movie_view', { movieId: movie.value.id })
})

async function toggleFavorite() {
  if (!auth.isAuthenticated) {
    await navigateTo(`/login?redirect=${encodeURIComponent(route.fullPath)}`)
    return
  }
  if (!movie.value) return
  favoriteBusy.value = true
  try {
    if (favorite.value) {
      await api(`/favorites/${movie.value.id}`, { method: 'DELETE' })
      favorite.value = false
    } else {
      await api(`/favorites/${movie.value.id}`, { method: 'POST' })
      favorite.value = true
    }
  } finally {
    favoriteBusy.value = false
  }
}

const resumeLabel = computed(() => {
  const progress = movie.value?.progress
  if (!progress || progress.completed || progress.percent < 3) return 'Watch now'
  return `Resume from ${Math.floor(progress.progressSeconds / 60)} min`
})

/* --------------------------------------------------------------------- SEO */

const canonical = computed(() => `${config.public.siteUrl}/movie/${slug.value}`)

useSeoMeta({
  title: () => (movie.value ? `${movie.value.title} (${movie.value.year ?? ''})`.trim() : 'Title'),
  description: () =>
    movie.value?.description?.slice(0, 300) ??
    'Watch on StreamBox — licensed and original streaming.',
  ogTitle: () => movie.value?.title ?? '',
  ogDescription: () => movie.value?.description?.slice(0, 300) ?? '',
  ogImage: () => movie.value?.backdropUrl ?? movie.value?.posterUrl ?? '',
  ogType: 'video.movie',
  ogUrl: canonical,
  twitterCard: 'summary_large_image',
  twitterTitle: () => movie.value?.title ?? '',
  twitterImage: () => movie.value?.backdropUrl ?? movie.value?.posterUrl ?? '',
})

useHead(() => ({
  link: [{ rel: 'canonical', href: canonical.value }],
  script: movie.value
    ? [
        {
          type: 'application/ld+json',
          /*
           * JSON-LD lets search engines render a rich result for the title.
           * `<` is escaped: this is written with innerHTML, so a title
           * containing a closing script tag would otherwise break out of the
           * surrounding element.
           */
          innerHTML: toJsonLd({
            '@context': 'https://schema.org',
            '@type': movie.value.type === 'SERIES' ? 'TVSeries' : 'Movie',
            name: movie.value.title,
            alternateName: movie.value.originalTitle ?? undefined,
            description: movie.value.description ?? undefined,
            image: movie.value.posterUrl ?? undefined,
            datePublished: movie.value.year ? `${movie.value.year}` : undefined,
            genre: movie.value.genres.map((genre) => genre.name),
            contentRating: movie.value.ageRating ? ageRatingLabel(movie.value.ageRating) : undefined,
            duration: movie.value.duration ? `PT${movie.value.duration}M` : undefined,
            aggregateRating: movie.value.rating
              ? {
                  '@type': 'AggregateRating',
                  ratingValue: movie.value.rating,
                  bestRating: 10,
                  ratingCount: Math.max(1, movie.value.viewCount),
                }
              : undefined,
            url: canonical.value,
          }),
        },
      ]
    : [],
}))

/** JSON, safe to embed inside a script element. */
function toJsonLd(value: Record<string, unknown>): string {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}
</script>

<template>
  <article v-if="movie" class="-mt-16 md:-mt-20">
    <!-- Backdrop header -->
    <div class="relative isolate">
      <div class="absolute inset-0 -z-10">
        <img
          v-if="movie.backdropUrl"
          :src="movie.backdropUrl"
          alt=""
          class="h-full w-full object-cover"
          fetchpriority="high"
        />
        <div class="absolute inset-0 bg-hero-fade" />
      </div>

      <div class="sb-container grid gap-6 pb-8 pt-24 sm:pt-32 md:grid-cols-[220px_1fr] md:gap-10 lg:grid-cols-[260px_1fr]">
        <div class="mx-auto w-40 md:mx-0 md:w-full">
          <img
            v-if="movie.posterUrl"
            :src="movie.posterUrl"
            :alt="`${movie.title} poster`"
            class="w-full rounded-xl shadow-card ring-1 ring-white/10"
            width="260"
            height="390"
          />
        </div>

        <div>
          <div class="mb-3 flex flex-wrap items-center gap-2">
            <SbBadge tone="brand">{{ movie.type === 'SERIES' ? 'Series' : 'Film' }}</SbBadge>
            <SbBadge v-if="movie.ageRating" outline>{{ ageRatingLabel(movie.ageRating) }}</SbBadge>
            <SbRating :value="movie.rating" />
          </div>

          <h1 class="text-balance text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
            {{ movie.title }}
          </h1>
          <p v-if="movie.originalTitle && movie.originalTitle !== movie.title" class="mt-1 text-sm text-slate-400">
            Original title: {{ movie.originalTitle }}
          </p>

          <dl class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-300">
            <div v-if="movie.year"><dt class="sr-only">Year</dt><dd>{{ movie.year }}</dd></div>
            <span v-if="movie.duration" class="text-slate-600">•</span>
            <div v-if="movie.duration">
              <dt class="sr-only">Duration</dt>
              <dd>{{ formatDuration(movie.duration) }}</dd>
            </div>
            <span v-if="movie.language" class="text-slate-600">•</span>
            <div v-if="movie.language">
              <dt class="sr-only">Language</dt>
              <dd class="uppercase">{{ movie.language }}</dd>
            </div>
          </dl>

          <div class="mt-3 flex flex-wrap gap-2">
            <NuxtLink
              v-for="genre in movie.genres"
              :key="genre.id"
              :to="`/movies?genre=${genre.slug}`"
              class="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-white/20"
            >
              {{ genre.name }}
            </NuxtLink>
          </div>

          <p v-if="movie.description" class="mt-5 max-w-3xl text-sm leading-relaxed text-slate-200 sm:text-base">
            {{ movie.description }}
          </p>

          <div class="mt-6 flex flex-wrap items-center gap-3">
            <SbButton size="lg" @click="navigateTo(`/watch/${movie.slug}`)">
              <svg viewBox="0 0 24 24" class="h-5 w-5" fill="currentColor" aria-hidden="true">
                <path d="M8 5l11 7-11 7z" />
              </svg>
              {{ resumeLabel }}
            </SbButton>

            <SbButton
              variant="secondary"
              size="lg"
              :loading="favoriteBusy"
              :aria-pressed="favorite"
              @click="toggleFavorite"
            >
              <svg
                viewBox="0 0 24 24"
                class="h-5 w-5"
                :fill="favorite ? 'currentColor' : 'none'"
                stroke="currentColor"
                stroke-width="1.8"
              >
                <path d="M12 20s-7-4.5-7-9a4 4 0 017-2.5A4 4 0 0119 11c0 4.5-7 9-7 9z" stroke-linecap="round" />
              </svg>
              {{ favorite ? 'In favourites' : 'Add to favourites' }}
            </SbButton>

            <SbButton v-if="movie.trailerUrl" variant="ghost" size="lg" @click="trailerOpen = true">
              Watch trailer
            </SbButton>
          </div>

          <div v-if="movie.progress && movie.progress.percent > 0" class="mt-5 max-w-sm">
            <div class="h-1.5 overflow-hidden rounded-full bg-white/15">
              <div class="h-full bg-brand-400" :style="{ width: `${movie.progress.percent}%` }" />
            </div>
            <p class="mt-1.5 text-xs text-slate-400">{{ movie.progress.percent }}% watched</p>
          </div>
        </div>
      </div>
    </div>

    <!-- Seasons and episodes -->
    <section v-if="movie.seasons?.length" class="sb-container py-6">
      <h2 class="mb-4 text-lg font-bold text-white sm:text-xl">Episodes</h2>
      <div v-for="season in movie.seasons" :key="season.id" class="mb-6">
        <h3 class="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
          {{ season.title ?? `Season ${season.number}` }}
        </h3>
        <ul class="divide-y divide-white/5 overflow-hidden rounded-xl bg-ink-850">
          <li v-for="episode in season.episodes" :key="episode.id">
            <NuxtLink
              :to="`/watch/${movie.slug}?episode=${episode.id}`"
              class="flex items-center gap-3 p-3 transition hover:bg-white/5"
            >
              <span class="w-8 shrink-0 text-center text-sm font-bold text-slate-500">
                {{ episode.number }}
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-semibold text-white">{{ episode.title }}</span>
                <span v-if="episode.description" class="block truncate text-xs text-slate-400">
                  {{ episode.description }}
                </span>
              </span>
              <span class="shrink-0 text-xs text-slate-500">{{ formatDuration(episode.duration) }}</span>
            </NuxtLink>
          </li>
        </ul>
      </div>
    </section>

    <AdBanner placement="movie-banner" :movie-id="movie.id" size="inline" />

    <MovieRow v-if="related?.items?.length" title="More like this" :items="related.items" />

    <!-- Licence / attribution: required for third-party or public-domain assets. -->
    <section v-if="movie.licenseNote" class="sb-container py-8">
      <div class="rounded-xl border border-white/10 bg-ink-900/60 p-4">
        <h2 class="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Licence and attribution
        </h2>
        <p class="mt-2 text-sm leading-relaxed text-slate-400">{{ movie.licenseNote }}</p>
      </div>
    </section>

    <!-- Trailer -->
    <Teleport to="body">
      <div
        v-if="trailerOpen && movie.trailerUrl"
        class="fixed inset-0 z-[80] grid place-items-center bg-black/90 p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Trailer"
        @click.self="trailerOpen = false"
      >
        <div class="w-full max-w-4xl">
          <video :src="movie.trailerUrl" class="w-full rounded-xl bg-black" controls autoplay playsinline />
          <div class="mt-3 text-right">
            <SbButton variant="ghost" @click="trailerOpen = false">Close</SbButton>
          </div>
        </div>
      </div>
    </Teleport>
  </article>
</template>
