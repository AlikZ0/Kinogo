<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{ tone?: 'neutral' | 'brand' | 'accent' | 'success' | 'danger'; outline?: boolean }>(),
  { tone: 'neutral' },
)

const classes = computed(() => [
  'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-4',
  props.outline
    ? {
        neutral: 'ring-1 ring-white/20 text-slate-300',
        brand: 'ring-1 ring-brand-400/60 text-brand-200',
        accent: 'ring-1 ring-accent-400/60 text-accent-400',
        success: 'ring-1 ring-success-400/60 text-success-400',
        danger: 'ring-1 ring-danger-400/60 text-danger-400',
      }[props.tone]
    : {
        neutral: 'bg-white/10 text-slate-200',
        brand: 'bg-brand-500/20 text-brand-200',
        accent: 'bg-accent-500/20 text-accent-400',
        success: 'bg-success-500/20 text-success-400',
        danger: 'bg-danger-500/20 text-danger-400',
      }[props.tone],
])
</script>

<template>
  <span :class="classes"><slot /></span>
</template>
