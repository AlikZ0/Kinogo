<script setup lang="ts">
import { SbButton, SbPagination } from '@streambox/ui'
import { AGE_RATINGS, LANGUAGES, PAGINATION } from '@streambox/config'
import type { GenreDto, MovieSummary, Paginated } from '@streambox/types'

const api = useApi()
const route = useRoute()
const router = useRouter()
const config = useRuntimeConfig()

const currentYear = new Date().getFullYear()
const sorts = [
  { value: 'popular', label: 'Popular' },
  { value: 'newest', label: 'Newest' },
  { value: 'rating', label: 'Top rated' },
  { value: 'alphabetical', label: 'A–Z' },
] as const

/** Filters live in the URL so a filtered catalogue is shareable and SSR-able. */
const filters = computed(() => ({
  genre: String(route.query.genre ?? ''),
  yearFrom: route.query.yearFrom ? Number(route.query.yearFrom) : undefined,
  yearTo: route.query.yearTo ? Number(route.query.yearTo) : undefined,
  ratingFrom: route.query.ratingFrom ? Number(route.query.ratingFrom) : undefined,
  language: String(route.query.language ?? ''),
  ageRating: String(route.query.ageRating ?? ''),
  type: String(route.query.type ?? ''),
  sort: String(route.query.sort ?? 'popular'),
  page: Number(route.query.page ?? 1),
}))

const filtersOpen = ref(false)
const items = ref<MovieSummary[]>([])
const infinite = ref(true)

const query = computed(() => {
  const value = filters.value
  return {
    ...(value.genre ? { genre: value.genre } : {}),
    ...(value.yearFrom ? { yearFrom: value.yearFrom } : {}),
    ...(value.yearTo ? { yearTo: value.yearTo } : {}),
    ...(value.ratingFrom ? { ratingFrom: value.ratingFrom } : {}),
    ...(value.language ? { language: value.language } : {}),
    ...(value.ageRating ? { ageRating: value.ageRating } : {}),
    ...(value.type ? { type: value.type } : {}),
    sort: value.sort,
    page: value.page,
    perPage: PAGINATION.defaultPerPage,
  }
})

const { data: genres } = await useAsyncData('genres', () => api<{ items: GenreDto[] }>('/genres'))

const { data, pending } = await useAsyncData<Paginated<MovieSummary>>(
  'catalogue',
  () => api<Paginated<MovieSummary>>('/movies', { query: query.value }),
  { watch: [query] },
)

// Infinite scroll appends; changing a filter resets the accumulator.
watch(
  data,
  (payload) => {
    if (!payload) return
    items.value = payload.meta.page === 1 ? payload.items : [...items.value, ...payload.items]
  },
  { immediate: true },
)

const activeFilterCount = computed(
  () =>
    [
      filters.value.genre,
      filters.value.yearFrom,
      filters.value.yearTo,
      filters.value.ratingFrom,
      filters.value.language,
      filters.value.ageRating,
      filters.value.type,
    ].filter(Boolean).length,
)

async function update(patch: Record<string, string | number | undefined>) {
  const next: Record<string, string | number | undefined | null> = {
    ...(route.query as Record<string, string>),
    ...patch,
    page: patch.page ?? 1,
  }
  for (const [key, value] of Object.entries(next)) {
    if (value === '' || value === undefined || value === null) delete next[key]
  }
  await router.push({ path: '/movies', query: next })
}

async function clearFilters() {
  await router.push({ path: '/movies', query: { sort: filters.value.sort } })
}

const sentinel = ref<HTMLElement | null>(null)
useIntersectionObserver(sentinel, ([entry]) => {
  if (!entry?.isIntersecting || pending.value || !infinite.value) return
  if (!data.value?.meta.hasNext) return
  void update({ page: filters.value.page + 1 })
})

useSeoMeta({
  title: 'Catalogue',
  description:
    'Browse the full StreamBox catalogue. Filter by genre, year, rating, language and age rating.',
  ogUrl: `${config.public.siteUrl}/movies`,
})
</script>

<template>
  <div class="sb-container py-6">
    <div class="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Catalogue</h1>
        <p class="mt-1 text-sm text-slate-400">
          {{ data?.meta.total ?? 0 }} titles
          <span v-if="activeFilterCount"> · {{ activeFilterCount }} filter(s) active</span>
        </p>
      </div>

      <div class="flex items-center gap-2">
        <label class="sr-only" for="sort">Sort by</label>
        <select
          id="sort"
          class="sb-input w-auto py-2"
          :value="filters.sort"
          @change="update({ sort: ($event.target as HTMLSelectElement).value })"
        >
          <option v-for="option in sorts" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
        <SbButton variant="secondary" size="md" @click="filtersOpen = !filtersOpen">
          Filters
          <span v-if="activeFilterCount" class="rounded bg-brand-500 px-1.5 text-[11px]">
            {{ activeFilterCount }}
          </span>
        </SbButton>
      </div>
    </div>

    <!-- Filter panel: a drawer on mobile, an inline card on desktop. -->
    <div v-if="filtersOpen" class="sb-card mb-6 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <label class="sb-label" for="f-genre">Genre</label>
        <select id="f-genre" class="sb-input" :value="filters.genre" @change="update({ genre: ($event.target as HTMLSelectElement).value })">
          <option value="">All genres</option>
          <option v-for="genre in genres?.items ?? []" :key="genre.id" :value="genre.slug">
            {{ genre.name }} ({{ genre.movieCount }})
          </option>
        </select>
      </div>

      <div>
        <label class="sb-label" for="f-type">Type</label>
        <select id="f-type" class="sb-input" :value="filters.type" @change="update({ type: ($event.target as HTMLSelectElement).value })">
          <option value="">Films and series</option>
          <option value="MOVIE">Films</option>
          <option value="SERIES">Series</option>
        </select>
      </div>

      <div>
        <label class="sb-label" for="f-language">Language</label>
        <select id="f-language" class="sb-input" :value="filters.language" @change="update({ language: ($event.target as HTMLSelectElement).value })">
          <option value="">Any language</option>
          <option v-for="language in LANGUAGES" :key="language.code" :value="language.code">
            {{ language.label }}
          </option>
        </select>
      </div>

      <div>
        <label class="sb-label" for="f-age">Age rating</label>
        <select id="f-age" class="sb-input" :value="filters.ageRating" @change="update({ ageRating: ($event.target as HTMLSelectElement).value })">
          <option value="">Any rating</option>
          <option v-for="rating in AGE_RATINGS" :key="rating.value" :value="rating.value">
            {{ rating.label }}
          </option>
        </select>
      </div>

      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="sb-label" for="f-year-from">Year from</label>
          <input
            id="f-year-from"
            class="sb-input"
            type="number"
            inputmode="numeric"
            :min="1888"
            :max="currentYear"
            :value="filters.yearFrom ?? ''"
            @change="update({ yearFrom: ($event.target as HTMLInputElement).value })"
          />
        </div>
        <div>
          <label class="sb-label" for="f-year-to">Year to</label>
          <input
            id="f-year-to"
            class="sb-input"
            type="number"
            inputmode="numeric"
            :min="1888"
            :max="currentYear"
            :value="filters.yearTo ?? ''"
            @change="update({ yearTo: ($event.target as HTMLInputElement).value })"
          />
        </div>
      </div>

      <div>
        <label class="sb-label" for="f-rating">Minimum rating: {{ filters.ratingFrom ?? 0 }}</label>
        <input
          id="f-rating"
          class="w-full accent-brand-400"
          type="range"
          min="0"
          max="9"
          step="0.5"
          :value="filters.ratingFrom ?? 0"
          @change="update({ ratingFrom: ($event.target as HTMLInputElement).value })"
        />
      </div>

      <div class="flex items-end gap-2">
        <SbButton variant="ghost" block @click="clearFilters">Clear all</SbButton>
      </div>

      <div class="flex items-end">
        <label class="flex cursor-pointer items-center gap-2 text-sm text-slate-300">
          <input v-model="infinite" type="checkbox" class="accent-brand-400" />
          Infinite scroll
        </label>
      </div>
    </div>

    <MovieGrid
      :items="items"
      :loading="pending && items.length === 0"
      empty-title="No titles match these filters"
      empty-description="Try widening the year range or clearing a filter."
    />

    <!-- Ad slots sit between content blocks, never inside the grid flow. -->
    <AdBanner placement="catalog-banner" size="inline" />

    <div v-if="infinite" ref="sentinel" class="h-10" />
    <div v-else class="mt-8">
      <SbPagination
        :page="data?.meta.page ?? 1"
        :total-pages="data?.meta.totalPages ?? 1"
        @change="(page) => update({ page })"
      />
    </div>

    <p v-if="pending && items.length > 0" class="py-6 text-center text-sm text-slate-500">
      Loading more…
    </p>
  </div>
</template>
