<script setup lang="ts">
import { SbBadge, SbButton, formatDate } from '@streambox/ui'
import { AGE_RATINGS, LANGUAGES } from '@streambox/config'
import type { GenreDto } from '@streambox/types'

interface VideoRow {
  id: string
  provider: string
  externalId: string | null
  hlsUrl: string | null
  playbackUrl: string | null
  quality: 'Q360' | 'Q480' | 'Q720' | 'Q1080'
  language: string
  subtitles: Array<{ language: string; label: string; url: string; default?: boolean }>
  isActive: boolean
  requiredPlan: 'FREE' | 'PREMIUM'
}

interface MovieRecord {
  id: string
  slug: string
  title: string
  originalTitle: string | null
  description: string | null
  year: number | null
  duration: number | null
  ageRating: string | null
  posterUrl: string | null
  backdropUrl: string | null
  trailerUrl: string | null
  rating: number | null
  language: string | null
  type: 'MOVIE' | 'SERIES'
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
  licenseNote: string | null
  viewCount: number
  updatedAt: string
  genres: GenreDto[]
  videos: VideoRow[]
}

const api = useApi()
const route = useRoute()
const auth = useAuthStore()

const isNew = computed(() => route.params.id === 'new')
const movieId = computed(() => String(route.params.id))

const saving = ref(false)
const savedAt = ref<string | null>(null)
const failure = ref<ReturnType<typeof toApiFailure> | null>(null)
const uploading = ref<'poster' | 'backdrop' | null>(null)

const emptyForm = {
  title: '',
  slug: '',
  originalTitle: '',
  description: '',
  year: null as number | null,
  duration: null as number | null,
  ageRating: '',
  posterUrl: '',
  backdropUrl: '',
  trailerUrl: '',
  rating: null as number | null,
  language: 'en',
  type: 'MOVIE' as 'MOVIE' | 'SERIES',
  status: 'DRAFT' as 'DRAFT' | 'PUBLISHED' | 'ARCHIVED',
  licenseNote: '',
  genreIds: [] as string[],
}

const form = reactive({ ...emptyForm })

const { data: genresData } = await useAsyncData('admin-genres', () =>
  api<{ items: Array<GenreDto & { movieCount: number }> }>('/admin/genres'),
)

const { data: movieData, refresh } = await useAsyncData(
  () => `admin-movie-${movieId.value}`,
  async () => (isNew.value ? null : api<{ movie: MovieRecord }>(`/admin/movies/${movieId.value}`)),
  { watch: [movieId] },
)

watch(
  movieData,
  (payload) => {
    const movie = payload?.movie
    if (!movie) return
    Object.assign(form, {
      title: movie.title,
      slug: movie.slug,
      originalTitle: movie.originalTitle ?? '',
      description: movie.description ?? '',
      year: movie.year,
      duration: movie.duration,
      ageRating: movie.ageRating ?? '',
      posterUrl: movie.posterUrl ?? '',
      backdropUrl: movie.backdropUrl ?? '',
      trailerUrl: movie.trailerUrl ?? '',
      rating: movie.rating,
      language: movie.language ?? 'en',
      type: movie.type,
      status: movie.status,
      licenseNote: movie.licenseNote ?? '',
      genreIds: movie.genres.map((genre) => genre.id),
    })
  },
  { immediate: true },
)

/** Strips empty strings so optional fields are sent as null, not "". */
function payload() {
  const blankToNull = (value: string) => (value.trim() === '' ? null : value.trim())
  return {
    title: form.title.trim(),
    ...(form.slug.trim() ? { slug: form.slug.trim() } : {}),
    originalTitle: blankToNull(form.originalTitle),
    description: blankToNull(form.description),
    year: form.year,
    duration: form.duration,
    ageRating: form.ageRating || null,
    posterUrl: blankToNull(form.posterUrl),
    backdropUrl: blankToNull(form.backdropUrl),
    trailerUrl: blankToNull(form.trailerUrl),
    rating: form.rating,
    language: form.language || null,
    type: form.type,
    status: form.status,
    licenseNote: blankToNull(form.licenseNote),
    genreIds: form.genreIds,
  }
}

async function save() {
  saving.value = true
  failure.value = null
  try {
    if (isNew.value) {
      const created = await api<{ movie: MovieRecord }>('/admin/movies', {
        method: 'POST',
        body: payload(),
      })
      await navigateTo(`/movies/${created.movie.id}`)
      return
    }
    await api(`/admin/movies/${movieId.value}`, { method: 'PATCH', body: payload() })
    savedAt.value = new Date().toISOString()
    await refresh()
  } catch (error) {
    failure.value = toApiFailure(error, 'Could not save this title.')
  } finally {
    saving.value = false
  }
}

async function upload(kind: 'poster' | 'backdrop', event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  uploading.value = kind
  failure.value = null
  try {
    const body = new FormData()
    body.append('file', file)
    const response = await api<{ asset: { url: string } }>(`/admin/uploads/${kind}`, {
      method: 'POST',
      body,
    })
    if (kind === 'poster') form.posterUrl = response.asset.url
    else form.backdropUrl = response.asset.url
  } catch (error) {
    failure.value = toApiFailure(error, 'Upload failed.')
  } finally {
    uploading.value = null
    input.value = ''
  }
}

async function togglePublish() {
  const publish = form.status !== 'PUBLISHED'
  await api(`/admin/movies/${movieId.value}/publish`, { method: 'POST', body: { publish } })
  form.status = publish ? 'PUBLISHED' : 'DRAFT'
  await refresh()
}

async function removeMovie() {
  if (!confirm('Delete this title permanently?')) return
  await api(`/admin/movies/${movieId.value}`, { method: 'DELETE' })
  await navigateTo('/movies')
}

useHead({ title: () => `${isNew.value ? 'New title' : form.title || 'Title'} · StreamBox Admin` })
</script>

<template>
  <div class="max-w-5xl">
    <div class="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <NuxtLink to="/movies" class="text-xs text-slate-500 hover:text-slate-300">
          ← Back to catalogue
        </NuxtLink>
        <h1 class="mt-1 text-2xl font-extrabold tracking-tight text-white">
          {{ isNew ? 'New title' : form.title || 'Untitled' }}
        </h1>
        <p v-if="!isNew && movieData?.movie" class="mt-1 flex items-center gap-2 text-sm text-slate-400">
          <SbBadge :tone="form.status === 'PUBLISHED' ? 'success' : 'accent'">{{ form.status }}</SbBadge>
          {{ movieData.movie.viewCount.toLocaleString() }} views · updated
          {{ formatDate(movieData.movie.updatedAt) }}
        </p>
      </div>

      <div class="flex flex-wrap gap-2">
        <SbButton v-if="!isNew" variant="secondary" @click="togglePublish">
          {{ form.status === 'PUBLISHED' ? 'Unpublish' : 'Publish' }}
        </SbButton>
        <SbButton v-if="!isNew && auth.canDelete" variant="danger" @click="removeMovie">
          Delete
        </SbButton>
        <SbButton :loading="saving" @click="save">
          {{ isNew ? 'Create title' : 'Save changes' }}
        </SbButton>
      </div>
    </div>

    <p v-if="failure" class="mb-4 rounded-lg bg-danger-500/10 px-3 py-2 text-sm text-danger-400">
      {{ failure.message }}
      <span v-if="Object.keys(failure.fields).length">
        ({{ Object.entries(failure.fields).map(([key, value]) => `${key}: ${value}`).join('; ') }})
      </span>
    </p>
    <p v-else-if="savedAt" class="mb-4 rounded-lg bg-success-500/10 px-3 py-2 text-sm text-success-400">
      Saved.
    </p>

    <div class="grid gap-4 lg:grid-cols-3">
      <!-- Metadata -->
      <section class="sb-card p-5 lg:col-span-2">
        <h2 class="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">Metadata</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="sm:col-span-2">
            <label class="sb-label" for="title">Title</label>
            <input id="title" v-model="form.title" class="sb-input" type="text" maxlength="200" />
          </div>
          <div>
            <label class="sb-label" for="slug">Slug <span class="text-slate-600">(URL)</span></label>
            <input
              id="slug"
              v-model="form.slug"
              class="sb-input"
              type="text"
              placeholder="generated from the title"
            />
          </div>
          <div>
            <label class="sb-label" for="originalTitle">Original title</label>
            <input id="originalTitle" v-model="form.originalTitle" class="sb-input" type="text" />
          </div>
          <div class="sm:col-span-2">
            <label class="sb-label" for="description">Description</label>
            <textarea id="description" v-model="form.description" class="sb-input min-h-24" rows="4" />
          </div>
          <div>
            <label class="sb-label" for="year">Year</label>
            <input id="year" v-model.number="form.year" class="sb-input" type="number" min="1888" />
          </div>
          <div>
            <label class="sb-label" for="duration">Runtime (minutes)</label>
            <input id="duration" v-model.number="form.duration" class="sb-input" type="number" min="1" />
          </div>
          <div>
            <label class="sb-label" for="rating">Rating (0–10)</label>
            <input
              id="rating"
              v-model.number="form.rating"
              class="sb-input"
              type="number"
              min="0"
              max="10"
              step="0.1"
            />
          </div>
          <div>
            <label class="sb-label" for="ageRating">Age rating</label>
            <select id="ageRating" v-model="form.ageRating" class="sb-input">
              <option value="">Not rated</option>
              <option v-for="rating in AGE_RATINGS" :key="rating.value" :value="rating.value">
                {{ rating.label }}
              </option>
            </select>
          </div>
          <div>
            <label class="sb-label" for="language">Language</label>
            <select id="language" v-model="form.language" class="sb-input">
              <option v-for="language in LANGUAGES" :key="language.code" :value="language.code">
                {{ language.label }}
              </option>
            </select>
          </div>
          <div>
            <label class="sb-label" for="type">Type</label>
            <select id="type" v-model="form.type" class="sb-input">
              <option value="MOVIE">Film</option>
              <option value="SERIES">Series</option>
            </select>
          </div>
          <div>
            <label class="sb-label" for="status">Status</label>
            <select id="status" v-model="form.status" class="sb-input">
              <option value="DRAFT">Draft</option>
              <option value="PUBLISHED">Published</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          </div>
          <div class="sm:col-span-2">
            <label class="sb-label" for="trailerUrl">Trailer URL</label>
            <input id="trailerUrl" v-model="form.trailerUrl" class="sb-input" type="url" />
          </div>
          <div class="sm:col-span-2">
            <label class="sb-label" for="licenseNote">Licence / attribution note</label>
            <textarea id="licenseNote" v-model="form.licenseNote" class="sb-input" rows="2" />
            <p class="mt-1 text-xs text-slate-500">
              Shown on the public title page. Required for licensed, public-domain or
              openly licensed assets.
            </p>
          </div>
        </div>
      </section>

      <div class="space-y-4">
        <!-- Artwork -->
        <section class="sb-card p-5">
          <h2 class="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">Artwork</h2>

          <div class="mb-4">
            <p class="sb-label">Poster (2:3)</p>
            <div class="mb-2 aspect-[2/3] w-28 overflow-hidden rounded-lg bg-ink-800">
              <img v-if="form.posterUrl" :src="form.posterUrl" alt="" class="h-full w-full object-cover" />
            </div>
            <input v-model="form.posterUrl" class="sb-input mb-2" type="url" placeholder="https://…" />
            <label class="inline-flex cursor-pointer items-center gap-2 text-xs text-brand-200 hover:text-white">
              <input type="file" class="sr-only" accept="image/*" @change="(e) => upload('poster', e)" />
              {{ uploading === 'poster' ? 'Uploading…' : 'Upload an image' }}
            </label>
          </div>

          <div>
            <p class="sb-label">Backdrop (16:9)</p>
            <div class="mb-2 aspect-video w-full overflow-hidden rounded-lg bg-ink-800">
              <img v-if="form.backdropUrl" :src="form.backdropUrl" alt="" class="h-full w-full object-cover" />
            </div>
            <input v-model="form.backdropUrl" class="sb-input mb-2" type="url" placeholder="https://…" />
            <label class="inline-flex cursor-pointer items-center gap-2 text-xs text-brand-200 hover:text-white">
              <input type="file" class="sr-only" accept="image/*" @change="(e) => upload('backdrop', e)" />
              {{ uploading === 'backdrop' ? 'Uploading…' : 'Upload an image' }}
            </label>
          </div>
        </section>

        <!-- Genres -->
        <section class="sb-card p-5">
          <h2 class="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Genres</h2>
          <div class="grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto">
            <label
              v-for="genre in genresData?.items ?? []"
              :key="genre.id"
              class="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-300 hover:bg-white/5"
            >
              <input v-model="form.genreIds" :value="genre.id" type="checkbox" class="accent-brand-400" />
              {{ genre.name }}
              <span class="ml-auto text-xs text-slate-600">{{ genre.movieCount }}</span>
            </label>
          </div>
        </section>
      </div>
    </div>

    <VideoManager v-if="!isNew" :movie-id="movieId" class="mt-4" />
  </div>
</template>
