<script setup lang="ts">
import { SbButton, SbPagination } from '@streambox/ui'
import type { FavoriteItem, Paginated } from '@streambox/types'

definePageMeta({ middleware: 'auth' })

const api = useApi()
const page = ref(1)

const { data, pending, refresh } = await useAsyncData<Paginated<FavoriteItem>>(
  'favorites',
  () => api<Paginated<FavoriteItem>>('/favorites', { query: { page: page.value, perPage: 24 } }),
  { watch: [page] },
)

const movies = computed(() => (data.value?.items ?? []).map((item) => item.movie))

async function remove(movieId: string) {
  await api(`/favorites/${movieId}`, { method: 'DELETE' })
  await refresh()
}

useSeoMeta({ title: 'Your favourites', robots: 'noindex,nofollow' })
</script>

<template>
  <div class="sb-container py-6">
    <h1 class="mb-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Favourites</h1>
    <p class="mb-6 text-sm text-slate-400">{{ data?.meta.total ?? 0 }} saved title(s)</p>

    <div
      v-if="pending || movies.length"
      class="grid grid-cols-2 gap-3 xs:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6"
    >
      <template v-if="pending && !movies.length">
        <div v-for="index in 10" :key="index" class="sb-skeleton aspect-[2/3]" />
      </template>
      <div v-for="movie in movies" v-else :key="movie.id" class="group relative">
        <MovieCard :movie="movie" />
        <button
          type="button"
          class="absolute right-2 top-2 rounded-lg bg-black/70 p-1.5 text-slate-300 opacity-0 transition hover:text-danger-400 focus-visible:opacity-100 group-hover:opacity-100 md:opacity-0"
          :aria-label="`Remove ${movie.title} from favourites`"
          @click.prevent="remove(movie.id)"
        >
          <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </div>

    <div v-else class="py-16 text-center">
      <h2 class="text-base font-semibold text-slate-200">Nothing saved yet</h2>
      <p class="mx-auto mt-2 max-w-sm text-sm text-slate-400">
        Tap the heart on any title to keep it here across your devices.
      </p>
      <SbButton class="mt-5" @click="navigateTo('/movies')">Browse the catalogue</SbButton>
    </div>

    <div v-if="(data?.meta.totalPages ?? 1) > 1" class="mt-8">
      <SbPagination :page="page" :total-pages="data?.meta.totalPages ?? 1" @change="(next) => (page = next)" />
    </div>
  </div>
</template>
