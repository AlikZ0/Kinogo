<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ page: number; totalPages: number }>()
const emit = defineEmits<{ change: [page: number] }>()

/** Windowed page list with ellipsis, e.g. 1 … 4 5 6 … 20 */
const pages = computed<Array<number | '...'>>(() => {
  const total = props.totalPages
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const out: Array<number | '...'> = [1]
  const start = Math.max(2, props.page - 1)
  const end = Math.min(total - 1, props.page + 1)
  if (start > 2) out.push('...')
  for (let p = start; p <= end; p++) out.push(p)
  if (end < total - 1) out.push('...')
  out.push(total)
  return out
})
</script>

<template>
  <nav v-if="totalPages > 1" class="flex flex-wrap items-center justify-center gap-1.5" aria-label="Pagination">
    <button
      type="button"
      class="touch-control rounded-md px-3 py-2 text-sm text-slate-300 hover:bg-white/10 disabled:opacity-40"
      :disabled="page <= 1"
      @click="emit('change', page - 1)"
    >
      Prev
    </button>
    <template v-for="(item, index) in pages" :key="`${item}-${index}`">
      <span v-if="item === '...'" class="px-2 text-slate-500">…</span>
      <button
        v-else
        type="button"
        class="touch-control min-w-9 rounded-md px-3 py-2 text-sm"
        :class="item === page ? 'bg-brand-500 font-semibold text-white' : 'text-slate-300 hover:bg-white/10'"
        :aria-current="item === page ? 'page' : undefined"
        @click="emit('change', item as number)"
      >
        {{ item }}
      </button>
    </template>
    <button
      type="button"
      class="touch-control rounded-md px-3 py-2 text-sm text-slate-300 hover:bg-white/10 disabled:opacity-40"
      :disabled="page >= totalPages"
      @click="emit('change', page + 1)"
    >
      Next
    </button>
  </nav>
</template>
