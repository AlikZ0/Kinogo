<script setup lang="ts">
import { SbBadge, SbButton, SbPagination, formatDate } from '@streambox/ui'

interface AdminMovie {
  id: string
  slug: string
  title: string
  year: number | null
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
  type: 'MOVIE' | 'SERIES'
  viewCount: number
  rating: number | null
  updatedAt: string
  videoCount: number
  genres: Array<{ id: string; name: string; slug: string }>
}

const api = useApi()
const auth = useAuthStore()

const page = ref(1)
const search = ref('')
const status = ref('')
const sort = ref<'updated' | 'newest' | 'title' | 'views'>('updated')
const debouncedSearch = refDebounced(search, 300)
const busyId = ref<string | null>(null)

const { data, pending, refresh } = await useAsyncData(
  'admin-movies',
  () =>
    api<{ items: AdminMovie[]; meta: { page: number; totalPages: number; total: number } }>(
      '/admin/movies',
      {
        query: {
          page: page.value,
          perPage: 20,
          sort: sort.value,
          ...(debouncedSearch.value ? { q: debouncedSearch.value } : {}),
          ...(status.value ? { status: status.value } : {}),
        },
      },
    ),
  { watch: [page, debouncedSearch, status, sort] },
)

async function togglePublish(movie: AdminMovie) {
  busyId.value = movie.id
  try {
    await api(`/admin/movies/${movie.id}/publish`, {
      method: 'POST',
      body: { publish: movie.status !== 'PUBLISHED' },
    })
    await refresh()
  } finally {
    busyId.value = null
  }
}

async function remove(movie: AdminMovie) {
  if (!confirm(`Delete “${movie.title}”? This also removes its video records.`)) return
  busyId.value = movie.id
  try {
    await api(`/admin/movies/${movie.id}`, { method: 'DELETE' })
    await refresh()
  } finally {
    busyId.value = null
  }
}

useHead({ title: 'Catalogue · StreamBox Admin' })
</script>

<template>
  <div>
    <div class="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-extrabold tracking-tight text-white">Catalogue</h1>
        <p class="mt-1 text-sm text-slate-400">{{ data?.meta.total ?? 0 }} titles</p>
      </div>
      <SbButton @click="navigateTo('/movies/new')">Add title</SbButton>
    </div>

    <div class="mb-4 flex flex-wrap gap-2">
      <input
        v-model="search"
        class="sb-input max-w-xs"
        type="search"
        placeholder="Search title or slug…"
        aria-label="Search titles"
      />
      <select v-model="status" class="sb-input w-auto" aria-label="Filter by status">
        <option value="">Any status</option>
        <option value="PUBLISHED">Published</option>
        <option value="DRAFT">Draft</option>
        <option value="ARCHIVED">Archived</option>
      </select>
      <select v-model="sort" class="sb-input w-auto" aria-label="Sort">
        <option value="updated">Recently updated</option>
        <option value="newest">Newest</option>
        <option value="title">Title A–Z</option>
        <option value="views">Most viewed</option>
      </select>
    </div>

    <div class="overflow-x-auto rounded-xl bg-ink-850 ring-1 ring-white/5">
      <table class="adm-table min-w-[860px]">
        <thead>
          <tr>
            <th>Title</th>
            <th>Type</th>
            <th>Status</th>
            <th>Genres</th>
            <th class="text-right">Renditions</th>
            <th class="text-right">Views</th>
            <th>Updated</th>
            <th class="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="pending && !data">
            <td colspan="8" class="py-8 text-center text-slate-500">Loading…</td>
          </tr>
          <tr v-for="movie in data?.items ?? []" :key="movie.id">
            <td>
              <NuxtLink :to="`/movies/${movie.id}`" class="font-semibold text-white hover:text-brand-200">
                {{ movie.title }}
              </NuxtLink>
              <span class="ml-1 text-xs text-slate-500">{{ movie.year ?? '' }}</span>
              <p class="text-xs text-slate-600">/{{ movie.slug }}</p>
            </td>
            <td>{{ movie.type === 'SERIES' ? 'Series' : 'Film' }}</td>
            <td>
              <SbBadge
                :tone="movie.status === 'PUBLISHED' ? 'success' : movie.status === 'DRAFT' ? 'accent' : 'neutral'"
              >
                {{ movie.status }}
              </SbBadge>
            </td>
            <td class="max-w-[220px] truncate text-slate-400">
              {{ movie.genres.map((genre) => genre.name).join(', ') || '—' }}
            </td>
            <td class="text-right font-mono">
              <span :class="movie.videoCount === 0 ? 'text-danger-400' : ''">{{ movie.videoCount }}</span>
            </td>
            <td class="text-right font-mono">{{ movie.viewCount.toLocaleString() }}</td>
            <td class="whitespace-nowrap text-slate-400">{{ formatDate(movie.updatedAt) }}</td>
            <td>
              <div class="flex justify-end gap-1.5">
                <SbButton size="sm" variant="secondary" @click="navigateTo(`/movies/${movie.id}`)">
                  Edit
                </SbButton>
                <SbButton
                  size="sm"
                  :variant="movie.status === 'PUBLISHED' ? 'ghost' : 'primary'"
                  :loading="busyId === movie.id"
                  @click="togglePublish(movie)"
                >
                  {{ movie.status === 'PUBLISHED' ? 'Unpublish' : 'Publish' }}
                </SbButton>
                <SbButton
                  v-if="auth.canDelete"
                  size="sm"
                  variant="danger"
                  :loading="busyId === movie.id"
                  @click="remove(movie)"
                >
                  Delete
                </SbButton>
              </div>
            </td>
          </tr>
          <tr v-if="!pending && data?.items.length === 0">
            <td colspan="8" class="py-8 text-center text-slate-500">No titles match these filters.</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="mt-5">
      <SbPagination
        :page="page"
        :total-pages="data?.meta.totalPages ?? 1"
        @change="(next) => (page = next)"
      />
    </div>
  </div>
</template>
