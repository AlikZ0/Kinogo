<script setup lang="ts">
import { SbButton } from '@streambox/ui'
import type { GenreDto } from '@streambox/types'

const api = useApi()
const auth = useAuthStore()

const name = ref('')
const slug = ref('')
const description = ref('')
const busy = ref(false)
const failure = ref<ReturnType<typeof toApiFailure> | null>(null)
const editingId = ref<string | null>(null)

const { data, refresh } = await useAsyncData('genres', () =>
  api<{ items: Array<GenreDto & { movieCount: number; description: string | null }> }>('/admin/genres'),
)

function reset() {
  name.value = ''
  slug.value = ''
  description.value = ''
  editingId.value = null
}

function startEdit(genre: { id: string; name: string; slug: string; description: string | null }) {
  editingId.value = genre.id
  name.value = genre.name
  slug.value = genre.slug
  description.value = genre.description ?? ''
}

async function submit() {
  busy.value = true
  failure.value = null
  try {
    const body = {
      name: name.value.trim(),
      ...(slug.value.trim() ? { slug: slug.value.trim() } : {}),
      description: description.value.trim() || null,
    }
    if (editingId.value) {
      await api(`/admin/genres/${editingId.value}`, { method: 'PATCH', body })
    } else {
      await api('/admin/genres', { method: 'POST', body })
    }
    reset()
    await refresh()
  } catch (error) {
    failure.value = toApiFailure(error, 'Could not save this genre.')
  } finally {
    busy.value = false
  }
}

async function remove(genre: { id: string; name: string; movieCount: number }) {
  const warning =
    genre.movieCount > 0
      ? `“${genre.name}” is used by ${genre.movieCount} title(s). Deleting it removes those links. Continue?`
      : `Delete “${genre.name}”?`
  if (!confirm(warning)) return
  await api(`/admin/genres/${genre.id}`, { method: 'DELETE' })
  await refresh()
}

useHead({ title: 'Genres · StreamBox Admin' })
</script>

<template>
  <div class="max-w-4xl">
    <h1 class="text-2xl font-extrabold tracking-tight text-white">Genres</h1>
    <p class="mt-1 text-sm text-slate-400">The taxonomy used by catalogue filters and home rails.</p>

    <form class="sb-card mt-5 grid gap-3 p-5 sm:grid-cols-[1fr_1fr_auto]" @submit.prevent="submit">
      <div>
        <label class="sb-label" for="g-name">Name</label>
        <input id="g-name" v-model="name" class="sb-input" type="text" required maxlength="60" />
      </div>
      <div>
        <label class="sb-label" for="g-slug">Slug</label>
        <input id="g-slug" v-model="slug" class="sb-input" type="text" placeholder="auto" />
      </div>
      <div class="flex items-end gap-2">
        <SbButton type="submit" :loading="busy">{{ editingId ? 'Save' : 'Add genre' }}</SbButton>
        <SbButton v-if="editingId" variant="ghost" @click="reset">Cancel</SbButton>
      </div>
      <div class="sm:col-span-3">
        <label class="sb-label" for="g-desc">Description</label>
        <input id="g-desc" v-model="description" class="sb-input" type="text" maxlength="500" />
      </div>
      <p v-if="failure" class="rounded-lg bg-danger-500/10 px-3 py-2 text-sm text-danger-400 sm:col-span-3">
        {{ failure.message }}
      </p>
    </form>

    <div class="mt-5 overflow-x-auto rounded-xl bg-ink-850 ring-1 ring-white/5">
      <table class="adm-table min-w-[560px]">
        <thead>
          <tr>
            <th>Name</th>
            <th>Slug</th>
            <th>Description</th>
            <th class="text-right">Titles</th>
            <th class="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="genre in data?.items ?? []" :key="genre.id">
            <td class="font-semibold text-white">{{ genre.name }}</td>
            <td class="text-slate-400">{{ genre.slug }}</td>
            <td class="max-w-[280px] truncate text-slate-400">{{ genre.description ?? '—' }}</td>
            <td class="text-right font-mono">{{ genre.movieCount }}</td>
            <td>
              <div class="flex justify-end gap-1.5">
                <SbButton size="sm" variant="secondary" @click="startEdit(genre)">Edit</SbButton>
                <SbButton v-if="auth.canDelete" size="sm" variant="danger" @click="remove(genre)">
                  Delete
                </SbButton>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
