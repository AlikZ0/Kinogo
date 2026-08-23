<script setup lang="ts">
import { SEARCH } from '@streambox/config'
import type { MovieSummary } from '@streambox/types'

const open = defineModel<boolean>('open', { required: true })

const api = useApi()
const term = ref('')
const results = ref<Array<Pick<MovieSummary, 'id' | 'slug' | 'title' | 'year' | 'posterUrl' | 'type'>>>([])
const loading = ref(false)
const input = ref<HTMLInputElement | null>(null)

/** Debounced autocomplete — one request per settled keystroke burst. */
const debounced = refDebounced(term, SEARCH.debounceMs)

watch(debounced, async (value) => {
  const query = value.trim()
  if (query.length < SEARCH.minQueryLength) {
    results.value = []
    return
  }
  loading.value = true
  try {
    const response = await api<{ items: typeof results.value }>('/search/autocomplete', {
      query: { q: query },
    })
    results.value = response.items
  } catch {
    results.value = []
  } finally {
    loading.value = false
  }
})

watch(open, async (value) => {
  if (!value) return
  await nextTick()
  input.value?.focus()
})

function close() {
  open.value = false
  term.value = ''
  results.value = []
}

async function submit() {
  const query = term.value.trim()
  if (query.length < SEARCH.minQueryLength) return
  close()
  await navigateTo({ path: '/search', query: { q: query } })
}

async function go(slug: string) {
  close()
  await navigateTo(`/movie/${slug}`)
}
</script>

<template>
  <Transition name="overlay">
    <div
      v-if="open"
      class="fixed inset-0 z-[60] bg-ink-950/95 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Search the catalogue"
      @keydown.esc="close"
    >
      <div class="sb-container pt-[max(1.5rem,env(safe-area-inset-top))]">
        <form class="flex items-center gap-2" @submit.prevent="submit">
          <div class="relative flex-1">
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
              ref="input"
              v-model="term"
              type="search"
              class="sb-input h-12 pl-11 text-base"
              placeholder="Search titles, genres or a year…"
              enterkeyhint="search"
              autocomplete="off"
              aria-label="Search query"
            />
          </div>
          <button
            type="button"
            class="touch-control rounded-lg px-3 py-3 text-sm font-medium text-slate-300 hover:bg-white/10"
            @click="close"
          >
            Cancel
          </button>
        </form>

        <p v-if="term.trim().length && term.trim().length < SEARCH.minQueryLength" class="mt-4 text-sm text-slate-500">
          Keep typing — at least {{ SEARCH.minQueryLength }} characters.
        </p>

        <ul v-if="results.length" class="mt-5 divide-y divide-white/5 overflow-hidden rounded-xl bg-ink-900/80">
          <li v-for="item in results" :key="item.id">
            <button
              type="button"
              class="flex w-full items-center gap-3 p-3 text-left hover:bg-white/5"
              @click="go(item.slug)"
            >
              <img
                v-if="item.posterUrl"
                :src="item.posterUrl"
                :alt="''"
                class="h-16 w-11 shrink-0 rounded-md object-cover"
                loading="lazy"
                width="44"
                height="64"
              />
              <span class="min-w-0">
                <span class="block truncate text-sm font-semibold text-white">{{ item.title }}</span>
                <span class="block text-xs text-slate-400">
                  {{ item.year ?? '—' }} · {{ item.type === 'SERIES' ? 'Series' : 'Film' }}
                </span>
              </span>
            </button>
          </li>
        </ul>

        <p v-else-if="!loading && debounced.trim().length >= SEARCH.minQueryLength" class="mt-6 text-sm text-slate-400">
          Nothing matched “{{ debounced }}”.
        </p>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.overlay-enter-active,
.overlay-leave-active {
  transition: opacity 0.18s ease;
}
.overlay-enter-from,
.overlay-leave-to {
  opacity: 0;
}
</style>
