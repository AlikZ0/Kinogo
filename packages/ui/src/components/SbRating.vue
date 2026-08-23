<script setup lang="ts">
const props = withDefaults(defineProps<{ value?: number | null; compact?: boolean }>(), {})
</script>

<template>
  <span
    v-if="props.value != null"
    class="inline-flex items-center gap-1 text-xs font-semibold text-accent-400"
  >
    <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
      <path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17.9 6.4 20l1.2-6.2L3 9.5l6.3-.8L12 3z" />
    </svg>
    {{ props.value.toFixed(1) }}<span v-if="!compact" class="text-slate-500">/10</span>
  </span>
</template>
