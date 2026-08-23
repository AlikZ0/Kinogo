<script setup lang="ts">
import { SbPagination } from '@streambox/ui'
import { SEARCH } from '@streambox/config'
import type { MovieSummary, Paginated } from '@streambox/types'

const api = useApi()
const route = useRoute()
const router = useRouter()

const term = ref(String(route.query.q ?? ''))
const debounced = refDebounced(term, SEARCH.debounceMs)
const page = computed(() => Number(route.query.page ?? 1))

const ready = computed(() => debounced.value.trim().length >= SEARCH.minQueryLength)

const { data, pending } = await useAsyncData<Paginated<MovieSummary> | null>(
  'search',
  async () => {
    if (!ready.value) return null
    return api<Paginated<MovieSummary>>('/search', {
      query: { q: debounced.value.trim(), page: page.value, perPage: 24 },
    })
  },
  { watch: [debounced, page] },
)

// Keep the URL in step with the input so results are shareable.
watchDebounced(
  term,
  (value) => {
    void router.replace({ path: '/search', query: value ? { q: value } : {} })
  },
  { debounce: SEARCH.debounceMs },
)

useSeoMeta({
  title: () => (term.value ? `Search: ${term.value}` : 'Search'),
  robots: 'noindex,follow',
})
</script>

<template>
  <div class="sb-container py-6">
    <h1 class="mb-4 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Search</h1>

    <div class="relative max-w-2xl">
      <svg
        viewBox="0 0 24 24"
        class="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-3.6-3.6" stroke-linecap="round" />
      </svg>
      <input
        v-model="term"
        type="search"
        class="sb-input h-12 pl-11 text-base"
        placeholder="Title, genre or year…"
        enterkeyhint="search"
        autocomplete="off"
        aria-label="Search query"
      />
    </div>

    <p v-if="!ready" class="mt-6 text-sm text-slate-400">
      Type at least {{ SEARCH.minQueryLength }} characters to search the catalogue.
    </p>

    <template v-else>
      <p class="mt-6 mb-4 text-sm text-slate-400">
        {{ data?.meta.total ?? 0 }} result(s) for “{{ debounced.trim() }}”
      </p>

      <MovieGrid
        :items="data?.items ?? []"
        :loading="pending"
        empty-title="No matches"
        empty-description="Check the spelling, or try a genre name or a year."
      />

      <div class="mt-8">
        <SbPagination
          :page="data?.meta.page ?? 1"
          :total-pages="data?.meta.totalPages ?? 1"
          @change="(next) => router.push({ path: '/search', query: { q: debounced.trim(), page: next } })"
        />
      </div>
    </template>
  </div>
</template>
