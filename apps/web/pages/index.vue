<script setup lang="ts">
import type { GenreDto, MovieDetail, MovieSummary } from '@streambox/types'

interface HomePayload {
  hero: MovieDetail | null
  continueWatching: MovieSummary[]
  trending: MovieSummary[]
  popular: MovieSummary[]
  newReleases: MovieSummary[]
  topRated: MovieSummary[]
  recommended: MovieSummary[]
  genres: GenreDto[]
  genreRails: Array<{ genre: GenreDto; items: MovieSummary[] }>
}

const api = useApi()
const auth = useAuthStore()
const config = useRuntimeConfig()

const { data, pending, refresh } = await useAsyncData<HomePayload>('home', () =>
  api<HomePayload>('/home'),
)

// The server render is anonymous; once the session is restored the personalised
// rows ("Continue watching", "Recommended") are filled in.
watch(
  () => auth.isAuthenticated,
  (signedIn) => {
    if (signedIn) void refresh()
  },
)

useSeoMeta({
  title: 'Stream films and series',
  description:
    'StreamBox is a streaming platform for licensed and original content: browse the catalogue, resume where you left off and watch in up to Full HD.',
  ogTitle: `${config.public.siteName} — stream films and series`,
  ogDescription: 'Browse the catalogue, resume where you left off and watch in up to Full HD.',
  ogType: 'website',
  ogUrl: config.public.siteUrl,
  twitterCard: 'summary_large_image',
})
</script>

<template>
  <div class="-mt-16 md:-mt-20">
    <HeroBanner v-if="data?.hero" :movie="data.hero" />
    <div v-else class="sb-skeleton mx-4 mt-20 h-[46vh] rounded-2xl sm:mx-6" />

    <div class="relative z-10 -mt-6 sm:-mt-10">
      <MovieRow
        v-if="data?.continueWatching?.length"
        title="Continue watching"
        :items="data.continueWatching"
      />

      <MovieRow title="Trending now" :items="data?.trending ?? []" :loading="pending" to="/movies" />

      <AdBanner placement="home-banner" />

      <MovieRow
        v-if="auth.isAuthenticated && data?.recommended?.length"
        title="Recommended for you"
        :items="data.recommended"
        to="/movies?sort=popular"
      />

      <MovieRow
        title="New releases"
        :items="data?.newReleases ?? []"
        :loading="pending"
        to="/movies?sort=newest"
      />

      <MovieRow
        title="Top rated"
        :items="data?.topRated ?? []"
        :loading="pending"
        to="/movies?sort=rating"
      />

      <MovieRow title="Popular" :items="data?.popular ?? []" :loading="pending" />

      <!-- Genre navigation -->
      <section v-if="data?.genres?.length" class="sb-container py-6">
        <h2 class="mb-3 text-lg font-bold tracking-tight text-white sm:text-xl">Browse by genre</h2>
        <div class="flex flex-wrap gap-2">
          <NuxtLink
            v-for="genre in data.genres"
            :key="genre.id"
            :to="`/movies?genre=${genre.slug}`"
            class="rounded-full bg-ink-800 px-4 py-2 text-sm font-medium text-slate-200 ring-1 ring-white/5 transition hover:bg-brand-500 hover:text-white"
          >
            {{ genre.name }}
            <span class="ml-1 text-xs text-slate-500">{{ genre.movieCount }}</span>
          </NuxtLink>
        </div>
      </section>

      <MovieRow
        v-for="rail in data?.genreRails ?? []"
        :key="rail.genre.id"
        :title="rail.genre.name"
        :items="rail.items"
        :to="`/movies?genre=${rail.genre.slug}`"
      />
    </div>
  </div>
</template>
