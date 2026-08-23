<script setup lang="ts">
import { SbButton, SbPagination, formatDate, formatTimecode } from '@streambox/ui'
import type { Paginated, WatchHistoryItem } from '@streambox/types'

definePageMeta({ middleware: 'auth' })

const api = useApi()
const page = ref(1)
const filter = ref<'all' | 'inProgress' | 'completed'>('all')

const { data, pending, refresh } = await useAsyncData<Paginated<WatchHistoryItem>>(
  'history',
  () =>
    api<Paginated<WatchHistoryItem>>('/history', {
      query: {
        page: page.value,
        perPage: 20,
        ...(filter.value === 'all' ? {} : { completed: filter.value === 'completed' }),
      },
    }),
  { watch: [page, filter] },
)

async function removeEntry(movieId: string) {
  await api(`/history/${movieId}`, { method: 'DELETE' })
  await refresh()
}

async function clearAll() {
  if (!confirm('Remove your entire watch history? This cannot be undone.')) return
  await api('/history', { method: 'DELETE' })
  await refresh()
}

useSeoMeta({ title: 'Watch history', robots: 'noindex,nofollow' })
</script>

<template>
  <div class="sb-container py-6">
    <div class="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Watch history</h1>
        <p class="mt-1 text-sm text-slate-400">{{ data?.meta.total ?? 0 }} entries</p>
      </div>
      <div class="flex items-center gap-2">
        <select v-model="filter" class="sb-input w-auto py-2" aria-label="Filter history">
          <option value="all">Everything</option>
          <option value="inProgress">In progress</option>
          <option value="completed">Finished</option>
        </select>
        <SbButton v-if="(data?.meta.total ?? 0) > 0" variant="ghost" @click="clearAll">
          Clear history
        </SbButton>
      </div>
    </div>

    <ul v-if="data?.items.length" class="divide-y divide-white/5 overflow-hidden rounded-xl bg-ink-850">
      <li v-for="entry in data.items" :key="entry.id" class="flex items-center gap-3 p-3">
        <NuxtLink :to="`/movie/${entry.movie.slug}`" class="shrink-0">
          <img
            v-if="entry.movie.posterUrl"
            :src="entry.movie.posterUrl"
            :alt="''"
            class="h-20 w-14 rounded-md object-cover"
            loading="lazy"
            width="56"
            height="80"
          />
        </NuxtLink>

        <div class="min-w-0 flex-1">
          <NuxtLink :to="`/movie/${entry.movie.slug}`" class="block truncate text-sm font-semibold text-white hover:text-brand-200">
            {{ entry.movie.title }}
          </NuxtLink>
          <p class="mt-0.5 text-xs text-slate-400">
            {{ entry.completed ? 'Finished' : `Stopped at ${formatTimecode(entry.progressSeconds)}` }}
            · {{ formatDate(entry.updatedAt) }}
          </p>
          <div class="mt-2 h-1 max-w-xs overflow-hidden rounded-full bg-white/10">
            <div
              class="h-full"
              :class="entry.completed ? 'bg-success-500' : 'bg-brand-400'"
              :style="{ width: `${entry.percent}%` }"
            />
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-1">
          <SbButton size="sm" variant="secondary" @click="navigateTo(`/watch/${entry.movie.slug}`)">
            {{ entry.completed ? 'Rewatch' : 'Resume' }}
          </SbButton>
          <button
            type="button"
            class="touch-control rounded-lg p-2 text-slate-500 hover:text-danger-400"
            :aria-label="`Remove ${entry.movie.title} from history`"
            @click="removeEntry(entry.movie.id)"
          >
            <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
            </svg>
          </button>
        </div>
      </li>
    </ul>

    <div v-else-if="!pending" class="py-16 text-center">
      <h2 class="text-base font-semibold text-slate-200">Nothing watched yet</h2>
      <p class="mt-2 text-sm text-slate-400">Your progress will appear here automatically.</p>
      <SbButton class="mt-5" @click="navigateTo('/')">Find something to watch</SbButton>
    </div>

    <div v-if="(data?.meta.totalPages ?? 1) > 1" class="mt-8">
      <SbPagination :page="page" :total-pages="data?.meta.totalPages ?? 1" @change="(next) => (page = next)" />
    </div>
  </div>
</template>
