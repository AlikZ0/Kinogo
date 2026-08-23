<script setup lang="ts">
import { SbBadge, SbButton } from '@streambox/ui'

interface Subtitle {
  language: string
  label: string
  url: string
  default?: boolean
}

interface VideoRow {
  id: string
  provider: string
  externalId: string | null
  hlsUrl: string | null
  playbackUrl: string | null
  quality: 'Q360' | 'Q480' | 'Q720' | 'Q1080'
  language: string
  subtitles: Subtitle[]
  isActive: boolean
  requiredPlan: 'FREE' | 'PREMIUM'
}

/**
 * Playback source management.
 *
 * A rendition points at a provider asset (`externalId`) or a URL the provider
 * will sign. Nothing here uploads or transcodes video: masters are ingested by
 * the video provider so large media never passes through the API.
 */
const props = defineProps<{ movieId: string }>()

const api = useApi()
const failure = ref<ReturnType<typeof toApiFailure> | null>(null)
const busy = ref(false)
const editing = ref<string | null>(null)

const QUALITIES = ['Q360', 'Q480', 'Q720', 'Q1080'] as const

const blank = () => ({
  provider: 'mock',
  externalId: '',
  hlsUrl: '',
  playbackUrl: '',
  quality: 'Q720' as (typeof QUALITIES)[number],
  language: 'en',
  requiredPlan: 'FREE' as 'FREE' | 'PREMIUM',
  isActive: true,
  subtitles: [] as Subtitle[],
})

const draft = reactive(blank())
const showForm = ref(false)

const { data, refresh } = await useAsyncData(
  () => `videos-${props.movieId}`,
  () => api<{ items: VideoRow[] }>(`/admin/movies/${props.movieId}/videos`),
  { watch: [() => props.movieId] },
)

function body() {
  return {
    provider: draft.provider,
    externalId: draft.externalId.trim() || null,
    hlsUrl: draft.hlsUrl.trim() || null,
    playbackUrl: draft.playbackUrl.trim() || null,
    quality: draft.quality,
    language: draft.language,
    requiredPlan: draft.requiredPlan,
    isActive: draft.isActive,
    subtitles: draft.subtitles.filter((track) => track.url && track.language),
  }
}

function startCreate() {
  Object.assign(draft, blank())
  editing.value = null
  showForm.value = true
}

function startEdit(video: VideoRow) {
  Object.assign(draft, {
    provider: video.provider,
    externalId: video.externalId ?? '',
    hlsUrl: video.hlsUrl ?? '',
    playbackUrl: video.playbackUrl ?? '',
    quality: video.quality,
    language: video.language,
    requiredPlan: video.requiredPlan,
    isActive: video.isActive,
    subtitles: [...(video.subtitles ?? [])],
  })
  editing.value = video.id
  showForm.value = true
}

async function submit() {
  busy.value = true
  failure.value = null
  try {
    if (editing.value) {
      await api(`/admin/movies/${props.movieId}/videos/${editing.value}`, {
        method: 'PATCH',
        body: body(),
      })
    } else {
      await api(`/admin/movies/${props.movieId}/videos`, { method: 'POST', body: body() })
    }
    showForm.value = false
    await refresh()
  } catch (error) {
    failure.value = toApiFailure(error, 'Could not save this rendition.')
  } finally {
    busy.value = false
  }
}

async function remove(video: VideoRow) {
  if (!confirm(`Delete the ${video.quality} rendition?`)) return
  await api(`/admin/movies/${props.movieId}/videos/${video.id}`, { method: 'DELETE' })
  await refresh()
}

function addSubtitle() {
  draft.subtitles.push({ language: 'en', label: 'English', url: '', default: draft.subtitles.length === 0 })
}
</script>

<template>
  <section class="sb-card p-5">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Playback sources
        </h2>
        <p class="mt-1 text-xs text-slate-500">
          One row per rendition. 1080p is normally Premium-only.
        </p>
      </div>
      <SbButton size="sm" @click="startCreate">Add rendition</SbButton>
    </div>

    <p v-if="failure" class="mb-3 rounded-lg bg-danger-500/10 px-3 py-2 text-sm text-danger-400">
      {{ failure.message }}
    </p>

    <div class="overflow-x-auto">
      <table class="adm-table min-w-[720px]">
        <thead>
          <tr>
            <th>Quality</th>
            <th>Provider</th>
            <th>Source</th>
            <th>Language</th>
            <th>Plan</th>
            <th>Subtitles</th>
            <th>Active</th>
            <th class="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="video in data?.items ?? []" :key="video.id">
            <td class="font-semibold text-white">{{ video.quality.replace('Q', '') }}p</td>
            <td>{{ video.provider }}</td>
            <td class="max-w-[280px] truncate text-xs text-slate-400">
              {{ video.externalId || video.hlsUrl || video.playbackUrl || '—' }}
            </td>
            <td class="uppercase">{{ video.language }}</td>
            <td>
              <SbBadge :tone="video.requiredPlan === 'PREMIUM' ? 'accent' : 'neutral'">
                {{ video.requiredPlan }}
              </SbBadge>
            </td>
            <td>{{ video.subtitles?.length ?? 0 }}</td>
            <td>
              <SbBadge :tone="video.isActive ? 'success' : 'danger'">
                {{ video.isActive ? 'yes' : 'no' }}
              </SbBadge>
            </td>
            <td>
              <div class="flex justify-end gap-1.5">
                <SbButton size="sm" variant="secondary" @click="startEdit(video)">Edit</SbButton>
                <SbButton size="sm" variant="danger" @click="remove(video)">Delete</SbButton>
              </div>
            </td>
          </tr>
          <tr v-if="(data?.items.length ?? 0) === 0">
            <td colspan="8" class="py-6 text-center text-slate-500">
              No renditions yet — this title cannot be played.
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Rendition editor -->
    <div v-if="showForm" class="mt-5 rounded-xl bg-ink-800/70 p-4">
      <h3 class="mb-3 text-sm font-semibold text-white">
        {{ editing ? 'Edit rendition' : 'New rendition' }}
      </h3>

      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label class="sb-label" for="v-quality">Quality</label>
          <select id="v-quality" v-model="draft.quality" class="sb-input">
            <option v-for="quality in QUALITIES" :key="quality" :value="quality">
              {{ quality.replace('Q', '') }}p
            </option>
          </select>
        </div>
        <div>
          <label class="sb-label" for="v-provider">Provider</label>
          <select id="v-provider" v-model="draft.provider" class="sb-input">
            <option value="mock">mock (self-hosted / test)</option>
            <option value="cloud">cloud (hosted platform)</option>
          </select>
        </div>
        <div>
          <label class="sb-label" for="v-plan">Required plan</label>
          <select id="v-plan" v-model="draft.requiredPlan" class="sb-input">
            <option value="FREE">Free</option>
            <option value="PREMIUM">Premium</option>
          </select>
        </div>
        <div>
          <label class="sb-label" for="v-external">Provider asset id</label>
          <input id="v-external" v-model="draft.externalId" class="sb-input" type="text" />
        </div>
        <div class="lg:col-span-2">
          <label class="sb-label" for="v-hls">HLS manifest URL</label>
          <input id="v-hls" v-model="draft.hlsUrl" class="sb-input" type="url" placeholder="https://…/master.m3u8" />
        </div>
        <div class="lg:col-span-2">
          <label class="sb-label" for="v-progressive">Progressive fallback URL</label>
          <input id="v-progressive" v-model="draft.playbackUrl" class="sb-input" type="url" />
        </div>
        <div>
          <label class="sb-label" for="v-language">Audio language</label>
          <input id="v-language" v-model="draft.language" class="sb-input" type="text" maxlength="8" />
        </div>
        <div class="flex items-end">
          <label class="flex cursor-pointer items-center gap-2 text-sm text-slate-300">
            <input v-model="draft.isActive" type="checkbox" class="accent-brand-400" />
            Active
          </label>
        </div>
      </div>

      <!-- Subtitles -->
      <div class="mt-4">
        <div class="mb-2 flex items-center justify-between">
          <p class="sb-label mb-0">Subtitle tracks</p>
          <button type="button" class="text-xs text-brand-200 hover:text-white" @click="addSubtitle">
            + Add track
          </button>
        </div>
        <div
          v-for="(track, index) in draft.subtitles"
          :key="index"
          class="mb-2 grid gap-2 sm:grid-cols-[80px_140px_1fr_80px_32px]"
        >
          <input v-model="track.language" class="sb-input" placeholder="en" maxlength="8" aria-label="Language code" />
          <input v-model="track.label" class="sb-input" placeholder="English" aria-label="Label" />
          <input v-model="track.url" class="sb-input" placeholder="https://…/subs.vtt" aria-label="URL" />
          <label class="flex items-center gap-1.5 text-xs text-slate-400">
            <input v-model="track.default" type="checkbox" class="accent-brand-400" />
            default
          </label>
          <button
            type="button"
            class="rounded-md p-2 text-slate-500 hover:text-danger-400"
            aria-label="Remove track"
            @click="draft.subtitles.splice(index, 1)"
          >
            ×
          </button>
        </div>
        <p v-if="draft.subtitles.length === 0" class="text-xs text-slate-500">
          No subtitle tracks configured for this rendition.
        </p>
      </div>

      <div class="mt-4 flex gap-2">
        <SbButton :loading="busy" @click="submit">
          {{ editing ? 'Save rendition' : 'Add rendition' }}
        </SbButton>
        <SbButton variant="ghost" @click="showForm = false">Cancel</SbButton>
      </div>
    </div>
  </section>
</template>
